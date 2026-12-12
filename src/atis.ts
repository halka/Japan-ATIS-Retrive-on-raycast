import {
  SwimClient,
  SwimHttpError,
  SwimSessionExpiredError,
} from "./swim/client";
import { SwimCredentials, SwimSession } from "./swim/types";

export interface AtisErrorInfo {
  error_code: string;
  error_description: string;
}

export interface AtisLocationPayload {
  location: string;
  atisinfo?: string[];
  atisInfo?: string[];
}

export interface AtisApiPayload {
  error_info: AtisErrorInfo[];
  data?: AtisLocationPayload[];
}

export interface AtisMessage {
  id: string;
  airport: string;
  rawText: string;
  informationCode: string | null;
  issueTimeGroup: string | null;
  issuedAtIso: string | null;
  isClosed: boolean;
}

export interface AirportAtisGroup {
  airport: string;
  status: "ok" | "no_data" | "unknown_airport" | "error";
  statusMessage?: string;
  messages: AtisMessage[];
}

export interface FetchAtisResult {
  groups: AirportAtisGroup[];
  session: SwimSession;
  fetchedAtIso: string;
}

export class SwimServiceError extends Error {
  public readonly code: string;
  public readonly description: string;

  constructor(code: string, description: string) {
    super(formatSwimServiceError(code, description));
    this.name = "SwimServiceError";
    this.code = code;
    this.description = description;
  }
}

export function formatSwimServiceError(
  code: string,
  description: string,
): string {
  switch (code) {
    case "1":
      return "No ATIS information available.";
    case "2":
      return "Airport ICAO code is required.";
    case "3":
      return "Display count is required.";
    case "4":
      return description
        ? `Unknown airport code: ${description}`
        : "Unknown airport code.";
    case "5":
      return "Airport limit exceeded.";
    case "6":
      return description
        ? `Invalid display count: ${description}`
        : "Invalid display count (must be 1-50).";
    case "99":
      return "Unexpected SWIM service error.";
    default:
      return description
        ? `SWIM service error (${code}): ${description}`
        : `SWIM service error (${code}).`;
  }
}

/**
 * Extracts valid 4-letter ASCII ICAO airport codes from free-form text,
 * preserving order and removing duplicates (matching SWIMATIS behavior).
 */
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

/**
 * Clamps display count to SWIM's supported 1..50 integer range (default 5).
 */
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

export interface FetchAtisParams {
  credentials: SwimCredentials;
  locations: string[];
  displayCount: number;
  client?: SwimClient;
  cachedSession?: SwimSession;
}

export async function fetchAtisReports({
  credentials,
  locations,
  displayCount,
  client = new SwimClient(),
  cachedSession,
}: FetchAtisParams): Promise<FetchAtisResult> {
  if (locations.length === 0) {
    throw new Error(
      "Enter at least one 4-letter ICAO airport code (e.g. RJTT).",
    );
  }
  const count = clampDisplayCount(displayCount);

  let usedCachedSession = false;
  if (cachedSession) {
    client.setSession(cachedSession);
    usedCachedSession = true;
  } else {
    await client.login(credentials);
  }

  const fetchSingleLocation = async (
    location: string,
  ): Promise<AtisApiPayload> => {
    try {
      return await client.getAtis<AtisApiPayload>({ location, dispcnt: count });
    } catch (error) {
      if (
        usedCachedSession &&
        (error instanceof SwimSessionExpiredError || isAuthHttpError(error))
      ) {
        usedCachedSession = false;
        client.clearSession();
        await client.login(credentials);
        return await client.getAtis<AtisApiPayload>({
          location,
          dispcnt: count,
        });
      }
      throw error;
    }
  };

  const groups: AirportAtisGroup[] = [];
  const now = new Date();
  let totalMessages = 0;
  let firstDeferredError: Error | undefined;

  for (const requestedLocation of locations) {
    let payload: AtisApiPayload;
    try {
      payload = await fetchSingleLocation(requestedLocation);
    } catch (error) {
      if (error instanceof SwimHttpError && error.operation === "Login") {
        throw error;
      }
      const err = error instanceof Error ? error : new Error(String(error));
      firstDeferredError ??= err;
      groups.push({
        airport: requestedLocation,
        status: "error",
        statusMessage: err.message,
        messages: [],
      });
      continue;
    }

    const result = payload?.error_info?.[0];
    if (!result) {
      const err = new Error(
        `Invalid SWIM response for ${requestedLocation}: missing error_info.`,
      );
      firstDeferredError ??= err;
      groups.push({
        airport: requestedLocation,
        status: "error",
        statusMessage: err.message,
        messages: [],
      });
      continue;
    }

    switch (result.error_code) {
      case "0": {
        const entries = Array.isArray(payload.data) ? payload.data : [];
        if (entries.length === 0) {
          groups.push({
            airport: requestedLocation,
            status: "no_data",
            statusMessage: "No ATIS reports returned.",
            messages: [],
          });
          break;
        }

        for (const entry of entries) {
          const airportCode = entry.location || requestedLocation;
          const rawReports = entry.atisinfo ?? entry.atisInfo ?? [];
          const messages = rawReports.map((rawText, index) =>
            parseAtisMessage(airportCode, rawText, index, now),
          );
          totalMessages += messages.length;
          groups.push({
            airport: airportCode,
            status: messages.length > 0 ? "ok" : "no_data",
            statusMessage:
              messages.length > 0 ? undefined : "No ATIS reports returned.",
            messages,
          });
        }
        break;
      }
      case "1":
        groups.push({
          airport: requestedLocation,
          status: "no_data",
          statusMessage: formatSwimServiceError(
            result.error_code,
            result.error_description,
          ),
          messages: [],
        });
        break;
      case "4":
        groups.push({
          airport: requestedLocation,
          status: "unknown_airport",
          statusMessage: formatSwimServiceError(
            result.error_code,
            result.error_description || requestedLocation,
          ),
          messages: [],
        });
        break;
      default:
        throw new SwimServiceError(result.error_code, result.error_description);
    }
  }

  if (
    totalMessages === 0 &&
    firstDeferredError &&
    groups.every((group) => group.status === "error")
  ) {
    throw firstDeferredError;
  }

  const session = client.getSession();
  if (!session) {
    throw new Error("SWIM session is unavailable.");
  }

  return {
    groups,
    session,
    fetchedAtIso: now.toISOString(),
  };
}

function isAuthHttpError(error: unknown): boolean {
  return (
    error instanceof SwimHttpError &&
    (error.status === 401 || error.status === 403)
  );
}
