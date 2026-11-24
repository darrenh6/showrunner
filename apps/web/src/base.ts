// set with VITE_BASE at build time, must match the worker's BASE_PATH
export const BASE: string = import.meta.env.BASE_URL;

// appUrl("auth/me") -> "/live/auth/me"
export const appUrl = (path: string): string => BASE + path.replace(/^\//, "");

export const routePath = (): string => "/" + location.pathname.slice(BASE.length).replace(/^\//, "");

export function goToLogin(): void {
  location.href = `${appUrl("login")}?next=${encodeURIComponent(location.pathname + location.search)}`;
}
