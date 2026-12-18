/**
 * Appearance: light, dark or the device's setting, plus an accent colour.
 *
 * The choice is saved on the profile (so it follows the person) and copied to
 * localStorage, which a tiny script in <head> reads before the page paints, so no page
 * flashes the wrong theme. The colours themselves are CSS variables in globals.css,
 * switched by <html data-theme="…" data-accent="…">.
 */

export type Theme = "system" | "light" | "dark";
export type Accent = "ochre" | "forest" | "slate" | "plum" | "teal" | "terracotta";
export type Appearance = { theme: Theme; accent: Accent };

export const THEMES: { id: Theme; label: string }[] = [
  { id: "system", label: "Match device" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

/** Swatches use the light-mode accent; each preset has a dark-mode twin in globals.css. */
export const ACCENTS: { id: Accent; label: string; swatch: string }[] = [
  { id: "ochre", label: "Ochre", swatch: "#b8862b" },
  { id: "forest", label: "Forest", swatch: "#3f7a52" },
  { id: "slate", label: "Slate blue", swatch: "#3d6a9a" },
  { id: "plum", label: "Plum", swatch: "#7d4b78" },
  { id: "teal", label: "Teal", swatch: "#2f7a78" },
  { id: "terracotta", label: "Terracotta", swatch: "#b0573a" },
];

export const APPEARANCE_KEY = "flow-appearance";

export function normalize(v: Partial<Record<keyof Appearance, unknown>> | null | undefined): Appearance {
  const theme = THEMES.some((t) => t.id === v?.theme) ? (v!.theme as Theme) : "system";
  const accent = ACCENTS.some((a) => a.id === v?.accent) ? (v!.accent as Accent) : "ochre";
  return { theme, accent };
}

/** Sets the attributes on <html> and keeps the browser's copy. */
export function applyAppearance(a: Appearance) {
  const root = document.documentElement;
  if (a.theme === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", a.theme);
  setThemeColor(a.theme);
  if (a.accent === "ochre") root.removeAttribute("data-accent");
  else root.setAttribute("data-accent", a.accent);
  try {
    localStorage.setItem(APPEARANCE_KEY, JSON.stringify(a));
  } catch {}
  window.dispatchEvent(new Event("flow-appearance"));
}

/** The top bar's colour: black in light mode, cream in dark mode. */
export const BAR = { light: "#000000", dark: "#f3efe6" };

/**
 * Keeps the phone's status bar and browser chrome the same colour as the top bar. The root
 * layout renders one theme-color tag per colour scheme; for Light or Dark both get that colour.
 */
function setThemeColor(theme: Theme) {
  const light = document.getElementById("flow-tc-light") as HTMLMetaElement | null;
  const dark = document.getElementById("flow-tc-dark") as HTMLMetaElement | null;
  if (light) light.content = theme === "system" ? BAR.light : BAR[theme];
  if (dark) dark.content = theme === "system" ? BAR.dark : BAR[theme];
}

export function storedAppearance(): Appearance {
  try {
    return normalize(JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? "null"));
  } catch {
    return normalize(null);
  }
}

/** Runs in <head> before anything paints. Keep it tiny and dependency-free. */
export const APPEARANCE_SCRIPT = `try{var a=JSON.parse(localStorage.getItem("${APPEARANCE_KEY}")||"null");var r=document.documentElement;if(a&&(a.theme==="light"||a.theme==="dark")){r.setAttribute("data-theme",a.theme);var c=a.theme==="dark"?"${BAR.dark}":"${BAR.light}";var m=function(){["flow-tc-light","flow-tc-dark"].forEach(function(i){var e=document.getElementById(i);if(e)e.content=c})};m();document.addEventListener("DOMContentLoaded",m)}if(a&&/^(forest|slate|plum|teal|terracotta)$/.test(a.accent))r.setAttribute("data-accent",a.accent)}catch(e){}`;
