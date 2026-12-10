// Starts the Discord Embedded App SDK and logs the user in.
// Outside Discord (a normal browser tab), it uses a development login.

import { DiscordSDK } from '@discord/embedded-app-sdk';

export interface Session {
  instanceId: string;
  accessToken: string;
  // The path before "/api". Inside Discord, all requests go through "/.proxy".
  apiBase: string;
  inDiscord: boolean;
}

const CLIENT_ID = import.meta.env.VITE_DISCORD_CLIENT_ID ?? '1580535572651577506';

export async function startSession(): Promise<Session> {
  const params = new URLSearchParams(location.search);
  if (!params.has('frame_id')) return devSession(params);

  const sdk = new DiscordSDK(CLIENT_ID);
  await sdk.ready();
  const { code } = await sdk.commands.authorize({
    client_id: CLIENT_ID,
    response_type: 'code',
    state: '',
    prompt: 'none',
    scope: ['identify'],
  });
  const res = await fetch('/.proxy/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  if (!res.ok) throw new Error('The server did not accept the Discord login.');
  const { access_token } = (await res.json()) as { access_token: string };
  await sdk.commands.authenticate({ access_token });
  return { instanceId: sdk.instanceId, accessToken: access_token, apiBase: '/.proxy', inDiscord: true };
}

// For a test in a browser: ?room=<name>&name=<player>. The server accepts
// this only when ALLOW_DEV_LOGIN=1.
function devSession(params: URLSearchParams): Session {
  let name = params.get('name');
  if (!name) {
    name = sessionStorage.getItem('sticky-dev-name') ?? `Player${Math.floor(Math.random() * 900 + 100)}`;
    sessionStorage.setItem('sticky-dev-name', name);
  }
  return {
    instanceId: params.get('room') ?? 'dev-room',
    accessToken: `dev:${name}`,
    apiBase: '',
    inDiscord: false,
  };
}
