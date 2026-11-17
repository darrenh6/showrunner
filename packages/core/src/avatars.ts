export interface Profile {
  name?: string;
  avatarUrl?: string;
  fetchedAt: number;
  // bot = fetched with the bot token, login = learned at sign-in
  source: "bot" | "login";
}

const CDN = "https://cdn.discordapp.com";

export function discordAvatarUrl(userId: string, avatarHash?: string | null): string {
  if (avatarHash) return `${CDN}/avatars/${userId}/${avatarHash}.png?size=128`;
  return `${CDN}/embed/avatars/${Number((BigInt(userId) >> 22n) % 6n)}.png`;
}
