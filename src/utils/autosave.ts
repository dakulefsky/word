// Keep the configured pause after an edit, but cap the entire unsaved burst.
export function autosaveDelay(intervalMs: number, firstEdit: number, now: number): number {
  return Math.max(0, Math.min(intervalMs, 10_000 - (now - firstEdit)));
}
