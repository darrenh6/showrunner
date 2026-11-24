export type Mode = "light" | "dark";

const KEY = "sr.theme";

// index.html sets the theme before first paint
export function currentMode(): Mode {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}

export function applyMode(mode: Mode): void {
  document.documentElement.setAttribute("data-theme", mode);
  try { localStorage.setItem(KEY, mode); } catch { /* storage blocked, choice not kept */ }
}
