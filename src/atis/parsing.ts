import type { AtisMessage } from "./types";

/** Extracts valid 4-letter ASCII ICAO codes, preserving order and removing duplicates. */
export function normalizeLocations(input: string): string[] {
  const seen = new Set<string>();
  const tokens = input
    .toUpperCase()
    .split(/[,、\s]+/)
    .map((token) => token.trim())
    .filter(Boolean);

  const result: string[] = [];
  for (const token of tokens) {
    if (/^[A-Z]{4}$/.test(token) && !seen.has(token)) {
      seen.add(token);
      result.push(token);
    }
  }
  return result;
}

/** Clamps the requested report count to SWIM's supported 1..50 range. */
export function clampDisplayCount(
  value: string | number | undefined,
  fallback = 5,
): number {
  const parsed =
    typeof value === "number"
      ? value
      : Number.parseInt(String(value ?? "").trim(), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(Math.max(Math.trunc(parsed), 1), 50);
}

function stripSurroundingPunctuation(token: string): string {
  return token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

export function isAtisClosed(rawText: string): boolean {
  return rawText
    .split(/\s+/)
    .map((token) => stripSurroundingPunctuation(token).toUpperCase())
    .includes("CLOSE");
}

export function extractInformationCode(
  rawText: string,
  closed = isAtisClosed(rawText),
): string | null {
  if (closed) {
    return null;
  }

  const firstLine = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstLine) {
    return "🚫";
  }

  const tokens = firstLine.split(/\s+/);
  const lastToken = tokens[tokens.length - 1];
  return lastToken && lastToken.length === 1 ? lastToken : "🚫";
}

export function extractIssueTimeGroup(rawText: string): string | null {
  const tokens = rawText.split(/\s+/);
  for (const rawToken of tokens) {
    const token = stripSurroundingPunctuation(rawToken).toUpperCase();
    if (/^\d{6}Z$/.test(token)) {
      return token;
    }
  }
  return null;
}

export function parseIssueDate(
  issueTimeGroup: string | null,
  referenceDate = new Date(),
): Date | null {
  if (!issueTimeGroup || !/^\d{6}Z$/i.test(issueTimeGroup)) {
    return null;
  }

  const day = Number.parseInt(issueTimeGroup.slice(0, 2), 10);
  const hour = Number.parseInt(issueTimeGroup.slice(2, 4), 10);
  const minute = Number.parseInt(issueTimeGroup.slice(4, 6), 10);

  if (
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth();
  let bestDate: Date | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (const offset of [-1, 0, 1]) {
    const monthStart = new Date(Date.UTC(refYear, refMonth + offset, 1));
    const candidate = new Date(
      Date.UTC(
        monthStart.getUTCFullYear(),
        monthStart.getUTCMonth(),
        day,
        hour,
        minute,
        0,
        0,
      ),
    );
    if (
      candidate.getUTCFullYear() !== monthStart.getUTCFullYear() ||
      candidate.getUTCMonth() !== monthStart.getUTCMonth() ||
      candidate.getUTCDate() !== day ||
      candidate.getUTCHours() !== hour ||
      candidate.getUTCMinutes() !== minute
    ) {
      continue;
    }
    const diff = Math.abs(candidate.getTime() - referenceDate.getTime());
    if (diff < bestDiff) {
      bestDiff = diff;
      bestDate = candidate;
    }
  }

  return bestDate;
}

export function parseAtisMessage(
  airport: string,
  rawText: string,
  index: number,
  referenceDate = new Date(),
): AtisMessage {
  const closed = isAtisClosed(rawText);
  const informationCode = extractInformationCode(rawText, closed);
  const issueTimeGroup = extractIssueTimeGroup(rawText);
  const issuedAt = parseIssueDate(issueTimeGroup, referenceDate);

  return {
    id: `${airport}-${index}-${issueTimeGroup ?? "unknown"}-${hashText(rawText)}`,
    airport,
    rawText,
    informationCode,
    issueTimeGroup,
    issuedAtIso: issuedAt ? issuedAt.toISOString() : null,
    isClosed: closed,
  };
}

function hashText(value: string): string {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
