const OLD = "design-bar.";

/** Small choices (last tab, panel, pill position) saved while the app was called Design Bar move to its new name. */
export function renameOldKeys(): void {
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith(OLD))) {
    const renamed = `solve-out-loud.${key.slice(OLD.length)}`;
    if (localStorage.getItem(renamed) === null) localStorage.setItem(renamed, localStorage.getItem(key) ?? "");
    localStorage.removeItem(key);
  }
}
