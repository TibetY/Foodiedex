import type {
  LinksFunction,
  LoaderFunction,
  MetaFunction,
} from "@remix-run/node";
import {
  Links,
  LiveReload,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLoaderData,
  useRouteError,
  isRouteErrorResponse,
  Link as RemixLink,
} from "@remix-run/react";

import { useContext } from "react";
import CssBaseline from '@mui/material/CssBaseline';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { ThemeProvider } from '@mui/material/styles';
import {
  makeListTheme,
  brandCssVars,
  KanpaiThemeProvider,
  DEFAULT_MODE,
  DEFAULT_ACCENT,
  getListTokens,
  modeFromCookieHeader,
  accentFromCookieHeader,
  type ListMode,
  type AccentName,
} from "./listTheme";

import { json } from "@remix-run/node";
import { useTranslation } from "react-i18next";
import { createSupabaseServerClient } from "~/supabase.server";
import { getServerSupabaseEnv, type PublicEnv } from "~/supabaseConfig";
import { resources, fallbackLng } from "~/i18n";
import Navbar from "./components/Navbar";
import SandTransition from "./components/SandTransition";
import { EmotionStyleContext } from "~/emotionStyles";
import tailwindHref from "~/tailwind.css?url";

/** Error boundary only — the app shell itself uses KanpaiThemeProvider, but a
 *  thrown loader/render error replaces the whole document before that ever
 *  mounts, so the boundary needs its own static fallback theme. */
const errorTheme = makeListTheme(DEFAULT_MODE, DEFAULT_ACCENT);

export const links: LinksFunction = () => [
  // SVG favicon (evergreen browsers) — the same Marker pin used in the
  // dashboard/shared-list headers, so the tab icon matches the in-app brand.
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  // Rasterized fallbacks: legacy browsers without SVG favicon support, and iOS
  // home-screen bookmarks.
  { rel: "icon", href: "/favicon.ico", sizes: "32x32" },
  { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
  { rel: "stylesheet", href: tailwindHref },
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Manrope:wght@300..700&display=swap",
  },
];

export const meta: MetaFunction<typeof loader> = ({ data }) => {
  const m = resources[fallbackLng].common.meta;
  // The browser chrome takes the page colour of whichever mode was rendered.
  const mode = (data as { mode?: ListMode } | undefined)?.mode ?? DEFAULT_MODE;
  return [
    { charSet: "utf-8" },
    { title: m.title },
    { name: "description", content: m.description },
    { name: "viewport", content: "width=device-width,initial-scale=1" },
    { name: "theme-color", content: getListTokens(mode, DEFAULT_ACCENT).pageBg },
  ];
};

export const loader: LoaderFunction = async ({ request }) => {
  const { supabase } = createSupabaseServerClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const ENV = getServerSupabaseEnv();
  // Theme preference rides cookies so the server paints the user's own look on
  // the very first byte — no flash of the default look before hydration.
  const cookieHeader = request.headers.get("Cookie");
  const mode = modeFromCookieHeader(cookieHeader);
  const accent = accentFromCookieHeader(cookieHeader);
  return json({ isLoggedIn: !!user, ENV, mode, accent });
};

export default function App() {
  const { ENV, mode, accent } = useLoaderData<{
    ENV: PublicEnv;
    mode: ListMode;
    accent: AccentName;
  }>();
  // Server-extracted critical CSS on the server; the same tags read back out of
  // the document on the client (see entry.client), so the markup is identical
  // and React owns these nodes instead of leaving them orphaned in <head>.
  const emotionStyles = useContext(EmotionStyleContext);
  const { t } = useTranslation();

  return (
    <html lang={fallbackLng} data-theme={mode} data-accent={accent}>
      <head>
        {/* MUI's styled engine looks for this tag the moment its module loads
            in the browser and, if it is missing, PREPENDS one to <head> — before
            React hydrates. Hydration then finds an extra node where it expects
            <Meta/>'s first tag, gives up, and re-renders the whole document.
            Rendering it ourselves, first, on the server and the client keeps
            the two trees identical. It must stay the first child of <head>. */}
        <meta name="emotion-insertion-point" content="" />
        <Meta />
        <Links />
        {/* Brand design tokens as CSS custom properties (generated from the same
            source as the MUI theme); KanpaiThemeProvider keeps the data-theme/
            data-accent attributes above in sync with the user's stored pick. */}
        <style dangerouslySetInnerHTML={{ __html: brandCssVars() }} />
        {emotionStyles.map((chunk) => (
          <style
            key={chunk.key + chunk.ids}
            data-emotion={`${chunk.key} ${chunk.ids}`}
            // A "<" has no business in CSS outside strings and url()s, where the
            // escape "\3c " means the same thing — so no value interpolated into
            // a style can ever close this tag and start a <script>.
            dangerouslySetInnerHTML={{ __html: chunk.css.replace(/</g, '\\3c ') }}
          />
        ))}
      </head>
      <body>
        <a href="#main-content" className="skip-to-main">
          {t("a11y.skipToMain")}
        </a>
        {/* The Emotion cache is provided by entry.client (browser) and
            entry.server (per request) — NOT here. A provider at this level runs
            in both environments and shadowed the server's request-scoped cache,
            leaving extractCriticalToChunks with nothing to inline and shipping
            an unstyled first paint. */}
        <KanpaiThemeProvider initialMode={mode} initialAccent={accent}>
          <CssBaseline />
          <Navbar />
          <main id="main-content">
            <Outlet />
          </main>
          <SandTransition />
        </KanpaiThemeProvider>
        <ScrollRestoration />
        <script
          dangerouslySetInnerHTML={{
            __html: `window.ENV = ${JSON.stringify(ENV)};`,
          }}
        />
        <Scripts />
        <LiveReload />
      </body>
    </html>
  );
}

/**
 * App-wide error boundary. Replaces the whole document tree when a loader or
 * render throws, so users see a friendly localized page instead of a raw stack
 * trace. Distinguishes 404 from other failures.
 */
export function ErrorBoundary() {
  const error = useRouteError();
  const { t } = useTranslation();

  const isNotFound = isRouteErrorResponse(error) && error.status === 404;
  const title = isNotFound ? t("errors.notFoundTitle") : t("errors.title");
  const body = isNotFound ? t("errors.notFoundBody") : t("errors.genericBody");

  return (
    <html lang="en">
      <head>
        <meta name="emotion-insertion-point" content="" />
        <title>{title}</title>
        <Meta />
        <Links />
      </head>
      <body>
        <ThemeProvider theme={errorTheme}>
          <CssBaseline />
          <Box
            component="main"
            sx={{
              minHeight: "100vh",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              textAlign: "center",
              gap: 2,
              px: 3,
            }}
          >
            <Typography variant="h3" component="h1">
              {title}
            </Typography>
            <Typography variant="body1" sx={{ color: "text.secondary", maxWidth: 440 }}>
              {body}
            </Typography>
            <Button component={RemixLink} to="/" variant="contained" sx={{ mt: 1 }}>
              {t("errors.backHome")}
            </Button>
          </Box>
        </ThemeProvider>
        <Scripts />
      </body>
    </html>
  );
}
