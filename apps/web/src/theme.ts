import type { PublicConfig } from "./api";

// default team colors, in palette order
const PALETTE = ["#3d6fc4", "#6a5acd", "#a15c00", "#2f5f9e", "#4a4fa3", "#6b8be0", "#8aa0e8", "#217a52"];

export function teamColor(config: Pick<PublicConfig, "teams">, teamId: string): string {
  const i = config.teams.findIndex((t) => t.id === teamId);
  return config.teams[i]?.color ?? PALETTE[(i < 0 ? 0 : i) % PALETTE.length]!;
}

// dark ink or white, by wcag luminance
export function teamInk(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return "#ffffff";
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1]!.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.3 ? "#1b2b4b" : "#ffffff";
}

export const teamInitial = (name: string): string => name.replace(/^team\s+/i, "").charAt(0).toUpperCase() || "?";
