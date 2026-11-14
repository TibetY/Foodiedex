import type { LoaderFunction, ActionFunction, LinksFunction } from '@remix-run/node';
import { json, redirect } from '@remix-run/node';
import { useLoaderData } from '@remix-run/react';
import leafletStylesHref from 'leaflet/dist/leaflet.css?url';
import { createSupabaseServerClient } from '~/supabase.server';
import { getSharedList, forkSharedList, type SharedList } from '~/services/sharedList.server';
import SharedListView from '~/components/SharedListView';

export const links: LinksFunction = () => [
  { rel: 'stylesheet', href: leafletStylesHref },
];

type LoaderData = {
  token: string;
  signedIn: boolean;
  shared: SharedList | null;
};

export const loader: LoaderFunction = async ({ request, params }) => {
  const token = params.token ?? '';
  const { supabase, headers } = createSupabaseServerClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const shared = await getSharedList(supabase, token);
  return json<LoaderData>(
    {
      token,
      signedIn: !!user,
      shared,
    },
    { headers }
  );
};

export const action: ActionFunction = async ({ request, params }) => {
  const token = params.token ?? '';
  const { supabase, headers } = createSupabaseServerClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Must be signed in to fork — send them to sign up / log in and back here.
  if (!user) {
    return redirect(`/login?next=${encodeURIComponent(`/s/${token}`)}`, { headers });
  }
  try {
    const newListId = await forkSharedList(supabase, token);
    return redirect(`/dashboard?list=${newListId}&forked=1`, { headers });
  } catch (error) {
    // The link likely expired between viewing and forking; reloading shows the
    // unavailable state if so.
    console.error('Error forking shared list:', error);
    return redirect(`/s/${encodeURIComponent(token)}`, { headers });
  }
};

export default function SharedListPage() {
  const { token, signedIn, shared } = useLoaderData<LoaderData>();
  return <SharedListView variant="share" token={token} signedIn={signedIn} shared={shared} />;
}
