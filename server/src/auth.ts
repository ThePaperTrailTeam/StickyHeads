// Talks to the Discord API: the OAuth2 code exchange and the user lookup.

import type { Profile } from './game/room.js';

const API = 'https://discord.com/api/v10';

export interface AuthConfig {
  clientId: string;
  clientSecret: string;
  allowDevLogin: boolean;
  fetch?: typeof fetch;
}

interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
  avatar?: string | null;
}

// The URL of the Discord profile picture of a user.
// A user with no picture gets one of the default Discord avatars.
export function avatarUrl(user: DiscordUser): string {
  if (user.avatar) {
    const ext = user.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.${ext}?size=128`;
  }
  let index = 0;
  try {
    index = Number((BigInt(user.id) >> 22n) % 6n);
  } catch {
    index = 0;
  }
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

export class Auth {
  private readonly cache = new Map<string, { profile: Profile; until: number }>();
  private readonly fetch: typeof fetch;

  constructor(private readonly config: AuthConfig) {
    this.fetch = config.fetch ?? fetch;
  }

  // Exchanges the code from `authorize()` for an access token.
  async exchangeCode(code: string): Promise<string | null> {
    const res = await this.fetch(`${API}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        grant_type: 'authorization_code',
        code,
      }),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { access_token?: unknown };
    return typeof body.access_token === 'string' ? body.access_token : null;
  }

  // Finds the user that owns the access token. The result stays in a cache
  // for 5 minutes, so that a reconnect does not call Discord again.
  async identify(accessToken: string, now = Date.now()): Promise<Profile | null> {
    if (this.config.allowDevLogin && accessToken.startsWith('dev:')) {
      const name = accessToken.slice(4).replace(/[^\w ]/g, '').slice(0, 32) || 'Dev';
      return { id: `dev-${name.toLowerCase()}`, name, avatarUrl: '' };
    }
    const hit = this.cache.get(accessToken);
    if (hit && hit.until > now) return hit.profile;
    const res = await this.fetch(`${API}/users/@me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const user = (await res.json()) as DiscordUser;
    if (typeof user.id !== 'string') return null;
    const profile: Profile = {
      id: user.id,
      name: user.global_name || user.username,
      avatarUrl: avatarUrl(user),
    };
    this.cache.set(accessToken, { profile, until: now + 5 * 60_000 });
    if (this.cache.size > 5000) this.cache.clear();
    return profile;
  }
}
