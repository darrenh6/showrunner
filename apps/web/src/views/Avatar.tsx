export function Avatar({ name, url, mini }: { name: string; url?: string; mini?: boolean }) {
  const size = mini ? 28 : 96;
  if (url) return <img class={`avatar${mini ? " mini" : ""}`} src={url} alt="" width={size} height={size} />;
  return <span class={`avatar${mini ? " mini" : ""} initials`} aria-hidden="true">{name.slice(0, 2).toUpperCase()}</span>;
}
