import type { LoaderFunction, LinksFunction, MetaFunction } from '@remix-run/node';
import { json } from '@remix-run/node';
import { useLoaderData } from '@remix-run/react';
import leafletStylesHref from 'leaflet/dist/leaflet.css?url';
import { createSupabaseServerClient } from '~/supabase.server';
import { getRecommendations, type SharedList } from '~/services/sharedList.server';
import SharedListView from '~/components/SharedListView';
import { resources, fallbackLng } from '~/i18n';

export const links: LinksFunction = () => [{ rel: 'stylesheet', href: leafletStylesHref }];

// Keep the root's charset, viewport and theme colour; replace only the title
// and description.
export const meta: MetaFunction = ({ matches }) => {
  const m = resources[fallbackLng].common.recommendations;
  const parent = matches
    .flatMap((match) => match.meta ?? [])
    .filter((tag) => !('title' in tag) && !('name' in tag && tag.name === 'description'));
  return [
    ...parent,
    { title: `${m.title} — The Foodiedex` },
    { name: 'description', content: m.metaDescription },
  ];
};

type LoaderData = { signedIn: boolean; shared: SharedList | null };

export const loader: LoaderFunction = async ({ request }) => {
  const { supabase, headers } = createSupabaseServerClient(request);
  const [
    {
      data: { user },
    },
    shared,
  ] = await Promise.all([supabase.auth.getUser(), getRecommendations(supabase)]);
  return json<LoaderData>({ signedIn: !!user, shared }, { headers });
};

export default function RecommendationsPage() {
  const { signedIn, shared } = useLoaderData<LoaderData>();
  return <SharedListView variant="recommendations" signedIn={signedIn} shared={shared} />;
}
