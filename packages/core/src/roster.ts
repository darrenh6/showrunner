export const slugify = (s: string): string =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "player";

export function uniqueId(base: string, taken: Set<string>): string {
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

export interface ImportedPlayer {
  id: string;
  name: string;
  teamId: string;
  discordId?: string;
}

// one player per line: name, team, discordId (comma or tab)
// team matches an id or a name ("A" matches "Team A")
export function parseRosterText(
  text: string,
  teams: { id: string; name: string }[],
  existingIds: Iterable<string>,
  // discord false drops the id column
  opts: { discord?: boolean } = {},
): { rows: ImportedPlayer[]; errors: string[] } {
  const withDiscord = opts.discord ?? true;
  const taken = new Set(existingIds);
  const rows: ImportedPlayer[] = [];
  const errors: string[] = [];
  const norm = (s: string) => s.trim().toLowerCase();

  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const parts = line.split(/[\t,]/).map((p) => p.trim());
    const [name = "", team = ""] = parts;
    const discord = withDiscord ? (parts[2] ?? "") : "";
    if (i === 0 && norm(name) === "name") return;  // skip header row
    const at = `line ${i + 1}`;
    if (!name) return void errors.push(`${at}: missing name`);
    const t = teams.find(
      (x) => x.id === team || norm(x.name) === norm(team) || norm(x.name).replace(/^team\s+/, "") === norm(team),
    );
    if (!t) return void errors.push(`${at}: unknown team "${team}"`);
    if (discord && !/^\d{5,25}$/.test(discord)) return void errors.push(`${at}: "${discord}" is not a Discord ID (numbers only)`);
    rows.push({
      id: uniqueId(slugify(name), taken),
      name,
      teamId: t.id,
      ...(discord ? { discordId: discord } : {}),
    });
  });
  return { rows, errors };
}
