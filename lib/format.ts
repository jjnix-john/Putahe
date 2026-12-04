/**
 * Format an ISO timestamp as a compact relative duration ("Just now", "5m", "2h", "3d").
 * Safely handles invalid or future dates without returning "NaNd".
 */
export function formatRelativeTime(isoString?: string | null): string {
  if (!isoString) return "";
  const ts = new Date(isoString).getTime();
  if (Number.isNaN(ts)) return "";
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

/**
 * Deterministic fallback companion icon ID for profiles without an avatar_url.
 */
export function getFallbackAvatarId(authorId: string): string {
  let hash = 0;
  for (let i = 0; i < authorId.length; i++) {
    hash = (hash * 31 + authorId.charCodeAt(i)) % 5;
  }
  return `companion-${(Math.abs(hash) % 5) + 1}`;
}

/**
 * Prefix a companion or display name with "Chef " without duplicating it
 * (e.g. "Chef Kusinero" stays "Chef Kusinero", not "Chef Chef Kusinero").
 */
export function formatChefName(
  rawName?: string | null,
  fallback = "Chef"
): string {
  const trimmed = (rawName ?? "").trim();
  if (!trimmed) return fallback;
  return /^chef\b/i.test(trimmed) ? trimmed : `Chef ${trimmed}`;
}
