// Escape plain text before it leaves the API for public/admin HTML surfaces.
export function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text =
    typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint' ? String(value) : '';
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** Strip control characters (except newline/tab) and trim. Keeps text as plain text. */
export function cleanPlainText(value: unknown, opts: { multiline?: boolean } = {}): string {
  if (typeof value !== 'string') return '';
  // Normalize line breaks/tabs in single-line text before stripping controls.
  const source = opts.multiline ? value : value.replace(/[\r\n\t]/g, ' ');
  const stripped = source.replace(/[^\P{C}\n\t]/gu, '');
  const trimmed = stripped.trim();
  return opts.multiline ? trimmed : trimmed.replace(/\s+/g, ' ');
}
