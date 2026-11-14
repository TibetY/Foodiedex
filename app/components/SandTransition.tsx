import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigation } from '@remix-run/react';
import Box from '@mui/material/Box';
import { useTranslation } from 'react-i18next';
import { FONT, useKanpaiTheme, type ListTokens } from '~/listTheme';
import { LogoMark } from '~/components/Logo';

/** Loads quicker than this never show the overlay, so fast pages don't flash. */
const SHOW_AFTER_MS = 250;
/** How long the sand takes to blow away once the new page is ready. */
const SCATTER_MS = 650;

type Phase = 'idle' | 'gather' | 'scatter';

interface Grain {
  x: number;
  y: number;
  sx: number; // start
  sy: number;
  tx: number; // target (a point of the logo)
  ty: number;
  vx: number; // scatter velocity
  vy: number;
  delay: number; // ms before it sets off
  dur: number; // ms to arrive
  curve: number; // sideways bow of its path, px
  size: number;
  color: string;
  glitter: boolean;
  seed: number;
}

/** Warm sand tones per mode: readable on the page colour, never grey. */
function sandPalette(mode: 'light' | 'dark', t: ListTokens) {
  return mode === 'dark'
    ? { sand: ['#E8C9A0', '#D9A877', '#C4915F', t.accent, '#F0D9B5'], glint: '#FFF4E0' }
    : { sand: ['#8A5A32', '#A3461F', '#B07A45', '#6B4A2E', '#C08A52'], glint: '#E2A25E' };
}

/**
 * Sample the logo into points: the three dots keep their own colours, the
 * wordmark becomes sand. Drawn off screen at CSS pixels, centred in w × h.
 */
function logoPoints(w: number, h: number, t: ListTokens, brand: string, mode: 'light' | 'dark') {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];

  let fontSize = Math.max(28, Math.min(46, w * 0.085));
  let mark = fontSize * 1.25;
  ctx.font = `600 ${fontSize}px ${FONT}`;
  let textW = ctx.measureText(brand).width;
  let gap = fontSize * 0.4;
  // Fit phones: shrink the whole lockup to the width minus the 16px gutters.
  const fit = (w - 32) / (mark + gap + textW);
  if (fit < 1) {
    fontSize *= fit;
    mark *= fit;
    gap *= fit;
    ctx.font = `600 ${fontSize}px ${FONT}`;
    textW = ctx.measureText(brand).width;
  }
  const left = (w - (mark + gap + textW)) / 2;
  const cy = h / 2;

  // The mark: the same three dots and ratios as <LogoMark> (26px box).
  const u = mark / 26;
  const dot = (l: number, tp: number, d: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(left + (l + d / 2) * u, cy - mark / 2 + (tp + d / 2) * u, (d / 2) * u, 0, Math.PI * 2);
    ctx.fill();
  };
  dot(0, 3, 17, t.accent);
  dot(9, 0, 12, t.markDot);
  dot(13, 12, 8, t.avatar2);

  ctx.fillStyle = '#010101'; // marker colour for "wordmark pixel"
  ctx.textBaseline = 'middle';
  ctx.fillText(brand, left + mark + gap, cy + fontSize * 0.04);

  const { data } = ctx.getImageData(0, 0, w, h);
  const step = 2;
  const { sand } = sandPalette(mode, t);
  const points: { x: number; y: number; color: string }[] = [];
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      if (data[i + 3] < 140) continue;
      // Anti-aliased edges round the marker colour a little either way.
      const isText = data[i] < 8 && data[i + 1] < 8 && data[i + 2] < 8;
      points.push({
        x,
        y,
        color: isText ? sand[(x * 7 + y * 13) % sand.length] : `rgb(${data[i]},${data[i + 1]},${data[i + 2]})`,
      });
    }
  }
  return points;
}

const easeInOut = (p: number) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/**
 * Between pages: the current page blurs away as glittering sand drifts in and
 * settles into the logo, then blows away when the next page is ready. Shown
 * only for real page changes that take a moment; reduced motion gets a fade.
 */
export default function SandTransition() {
  const navigation = useNavigation();
  const location = useLocation();
  const { tokens: t, mode } = useKanpaiTheme();
  const { t: tr } = useTranslation();
  const [phase, setPhase] = useState<Phase>('idle');
  // Bumped each time the sand starts gathering, so a new page change that
  // begins while the last one is still blowing away starts a fresh run.
  const [run, setRun] = useState(0);
  const phaseRef = useRef<Phase>('idle');
  phaseRef.current = phase;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  // A different page is loading (filters and searches on the same page don't count).
  const changingPage =
    navigation.state === 'loading' &&
    !!navigation.location &&
    navigation.location.pathname !== location.pathname;

  useEffect(() => {
    if (changingPage) {
      if (phaseRef.current === 'gather') return;
      const id = window.setTimeout(
        () => {
          setPhase('gather');
          setRun((n) => n + 1);
        },
        phaseRef.current === 'scatter' ? 0 : SHOW_AFTER_MS
      );
      return () => window.clearTimeout(id);
    }
    if (phaseRef.current === 'gather') {
      setPhase('scatter');
      const id = window.setTimeout(() => setPhase('idle'), SCATTER_MS);
      return () => window.clearTimeout(id);
    }
    if (phaseRef.current === 'scatter') {
      const id = window.setTimeout(() => setPhase('idle'), SCATTER_MS);
      return () => window.clearTimeout(id);
    }
  }, [changingPage]);

  const active = phase !== 'idle';

  // The sand itself: one animation loop for the whole visit, reading the phase
  // from a ref so a switch to "scatter" redirects the grains already in flight.
  useEffect(() => {
    if (run === 0 || reduced) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { glint } = sandPalette(mode, t);
    let points = logoPoints(w, h, t, tr('brand'), mode);
    const max = w < 600 ? 2200 : 3600;
    if (points.length > max) {
      // Even thinning keeps the letter shapes readable.
      const keep = max / points.length;
      points = points.filter((_, i) => (i * keep) % 1 < keep);
    }

    const grains: Grain[] = points.map((p, i) => {
      // Start scattered over the page, as if it were coming apart into sand,
      // with a breath of wind from the left.
      const sx = Math.random() * w * 1.1 - w * 0.1;
      const sy = Math.random() * h;
      return {
        x: sx,
        y: sy,
        sx,
        sy,
        tx: p.x,
        ty: p.y,
        vx: 0,
        vy: 0,
        delay: Math.random() * 250,
        dur: 700 + Math.random() * 450,
        curve: (Math.random() - 0.5) * Math.min(w, h) * 0.35,
        size: (w < 600 ? 1.3 : 1.6) + Math.random() * 0.9,
        color: p.color,
        glitter: i % 7 === 0,
        seed: Math.random() * Math.PI * 2,
      };
    });

    const start = performance.now();
    let scatterStart = 0;
    let raf = 0;

    const frame = (now: number) => {
      const elapsed = now - start;
      const scattering = phaseRef.current !== 'gather';
      if (scattering && !scatterStart) {
        scatterStart = now;
        const cx = w / 2;
        const cy = h / 2;
        for (const g of grains) {
          // Blow away from the centre, lifted and carried right by the wind.
          const dx = g.x - cx;
          const dy = g.y - cy;
          const len = Math.hypot(dx, dy) || 1;
          const speed = 2 + Math.random() * 5;
          g.vx = (dx / len) * speed + 2 + Math.random() * 2;
          g.vy = (dy / len) * speed - 1.5 - Math.random() * 2;
        }
      }

      ctx.clearRect(0, 0, w, h);
      const fade = scatterStart ? Math.max(0, 1 - (now - scatterStart) / SCATTER_MS) : 1;

      for (const g of grains) {
        if (scatterStart) {
          g.x += g.vx;
          g.y += g.vy;
          g.vy -= 0.04;
          g.vx *= 0.99;
        } else {
          const p = Math.min(1, Math.max(0, (elapsed - g.delay) / g.dur));
          const e = easeInOut(p);
          // A gently bowed path, like sand carried on a draught.
          const bow = Math.sin(p * Math.PI) * g.curve;
          const dx = g.tx - g.sx;
          const dy = g.ty - g.sy;
          const len = Math.hypot(dx, dy) || 1;
          g.x = g.sx + dx * e + (-dy / len) * bow;
          g.y = g.sy + dy * e + (dx / len) * bow;
          if (p >= 1) {
            // Settled: a faint shimmer in place.
            g.x += Math.sin(now / 420 + g.seed) * 0.35;
            g.y += Math.cos(now / 510 + g.seed) * 0.35;
          }
        }

        const twinkle = g.glitter ? 0.55 + 0.45 * Math.sin(now / 160 + g.seed * 3) : 1;
        ctx.globalAlpha = fade * twinkle * (g.glitter ? 1 : 0.92);
        ctx.fillStyle = g.glitter && twinkle > 0.85 ? glint : g.color;
        ctx.fillRect(g.x, g.y, g.size, g.size);
      }
      ctx.globalAlpha = 1;

      if (!scatterStart || fade > 0) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
    // One run per page change; theme changes mid-load are not worth a restart.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, reduced]);

  if (!active) return null;
  const leaving = phase === 'scatter';

  return (
    <Box
      sx={{
        position: 'fixed',
        inset: 0,
        zIndex: 2000,
        pointerEvents: leaving ? 'none' : 'auto',
        // The page behind blurs and fades away as the sand arrives.
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: 0,
          backgroundColor: t.pageBg,
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          animation: leaving
            ? `fdxSandOut ${SCATTER_MS}ms ease-in forwards`
            : 'fdxSandIn 420ms ease-out forwards',
        },
        '@keyframes fdxSandIn': { from: { opacity: 0 }, to: { opacity: 0.98 } },
        '@keyframes fdxSandOut': { from: { opacity: 0.98 }, to: { opacity: 0 } },
      }}
    >
      {reduced ? (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '14px',
            color: t.ink,
            fontFamily: FONT,
            fontWeight: 600,
            fontSize: 32,
            letterSpacing: '-0.02em',
            opacity: leaving ? 0 : 1,
            transition: 'opacity 300ms ease',
          }}
        >
          <LogoMark size={40} />
          {tr('brand')}
        </Box>
      ) : (
        <canvas ref={canvasRef} aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />
      )}
      <Box
        role="status"
        sx={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}
      >
        {leaving ? '' : tr('a11y.loadingPage')}
      </Box>
    </Box>
  );
}
