// Theme mode: an explicit user choice (localStorage) wins; otherwise prefers-color-scheme; otherwise light.
export const STORAGE_KEY = "play-frakma-theme";

export function initialTheme(storage, matchMedia) {
  try {
    const saved = storage && storage.getItem(STORAGE_KEY);
    if (saved === "dark" || saved === "light") return saved;
  } catch {}
  if (matchMedia && matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  return "light";
}

export function applyTheme(body, mode) {
  if (mode === "dark") body.setAttribute("arco-theme", "dark");
  else body.removeAttribute("arco-theme");
}

export function saveTheme(storage, mode) {
  try { storage.setItem(STORAGE_KEY, mode); } catch {}
}

// Status -> Arco semantic token (no hex). Used as the Tag color.
export const STATUS_COLOR = {
  ok: "rgb(var(--success-6))",
  degraded: "rgb(var(--warning-6))",
  error: "rgb(var(--danger-6))",
  checking: "rgb(var(--gray-6))",
};
