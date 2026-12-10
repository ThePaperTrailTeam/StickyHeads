import { describe, expect, it } from 'vitest';
import { Auth, avatarUrl } from '../src/auth.js';

function fakeFetch(routes: Record<string, { status: number; body: unknown }>) {
  const calls: string[] = [];
  const fn = (async (url: string | URL) => {
    const key = String(url);
    calls.push(key);
    const route = routes[key] ?? { status: 404, body: {} };
    return new Response(JSON.stringify(route.body), { status: route.status });
  }) as typeof fetch;
  return { fn, calls };
}

describe('avatarUrl', () => {
  it('uses the Discord profile picture', () => {
    expect(avatarUrl({ id: '1', username: 'x', avatar: 'abc' })).toBe(
      'https://cdn.discordapp.com/avatars/1/abc.png?size=128',
    );
    expect(avatarUrl({ id: '1', username: 'x', avatar: 'a_abc' })).toContain('.gif');
  });
  it('uses a default Discord avatar when the user has none', () => {
    expect(avatarUrl({ id: '80351110224678912', username: 'x', avatar: null })).toMatch(
      /^https:\/\/cdn\.discordapp\.com\/embed\/avatars\/[0-5]\.png$/,
    );
  });
});

describe('Auth', () => {
  const base = { clientId: 'id', clientSecret: 'secret', allowDevLogin: false };

  it('finds the user of a token and keeps it in the cache', async () => {
    const { fn, calls } = fakeFetch({
      'https://discord.com/api/v10/users/@me': {
        status: 200,
        body: { id: '42', username: 'sam', global_name: 'Sam', avatar: 'h' },
      },
    });
    const auth = new Auth({ ...base, fetch: fn });
    const profile = await auth.identify('token', 0);
    expect(profile).toEqual({ id: '42', name: 'Sam', avatarUrl: 'https://cdn.discordapp.com/avatars/42/h.png?size=128' });
    await auth.identify('token', 1000);
    expect(calls).toHaveLength(1);
  });

  it('refuses a token that Discord refuses', async () => {
    const { fn } = fakeFetch({ 'https://discord.com/api/v10/users/@me': { status: 401, body: {} } });
    expect(await new Auth({ ...base, fetch: fn }).identify('bad')).toBeNull();
  });

  it('accepts a dev login only when it is on', async () => {
    const { fn } = fakeFetch({});
    expect(await new Auth({ ...base, fetch: fn }).identify('dev:Ann')).toBeNull();
    expect(await new Auth({ ...base, allowDevLogin: true, fetch: fn }).identify('dev:Ann')).toEqual({
      id: 'dev-ann',
      name: 'Ann',
      avatarUrl: '',
    });
  });

  it('exchanges a code for an access token', async () => {
    const { fn } = fakeFetch({
      'https://discord.com/api/v10/oauth2/token': { status: 200, body: { access_token: 'tok' } },
    });
    expect(await new Auth({ ...base, fetch: fn }).exchangeCode('code')).toBe('tok');
  });
});
