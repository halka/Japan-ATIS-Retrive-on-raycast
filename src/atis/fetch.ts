import {
  SwimClient,
  SwimHttpError,
  SwimSessionExpiredError,
} from "../swim/client";
import type { SwimCredentials, SwimSession } from "../swim/types";
import { SwimServiceError, formatSwimServiceError } from "./errors";
import { clampDisplayCount, parseAtisMessage } from "./parsing";
import type {
  AtisErrorInfo,
  AtisLocationPayload,
  AirportAtisGroup,
  FetchAtisResult,
} from "./types";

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

  const fetchSingleLocation = async (location: string): Promise<unknown> => {
    try {
      return await client.getAtis<unknown>({
        location,
        dispcnt: count,
      });
    } catch (error) {
      if (
        usedCachedSession &&
        (error instanceof SwimSessionExpiredError || isAuthHttpError(error))
      ) {
        usedCachedSession = false;
        client.clearSession();
        await client.login(credentials);
        return await client.getAtis<unknown>({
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
    let payload: unknown;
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

    const result = firstErrorInfo(payload);
    if (!result) {
      const err = new Error(
        `Invalid SWIM response for ${requestedLocation}: missing valid error_info.`,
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
        const entries = readLocationEntries(payload);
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
          const airportCode =
            normalizeResponseAirport(entry.location) ?? requestedLocation;
          const rawReports = entry.atisinfo ?? entry.atisInfo ?? [];
          const messages = rawReports
            .slice(0, count)
            .map((rawText, index) =>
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

function firstErrorInfo(payload: unknown): AtisErrorInfo | undefined {
  if (!isRecord(payload) || !Array.isArray(payload.error_info)) {
    return undefined;
  }

  const candidate = payload.error_info[0];
  if (
    !isRecord(candidate) ||
    typeof candidate.error_code !== "string" ||
    typeof candidate.error_description !== "string"
  ) {
    return undefined;
  }

  return {
    error_code: candidate.error_code,
    error_description: candidate.error_description,
  };
}

function readLocationEntries(payload: unknown): AtisLocationPayload[] {
  if (!isRecord(payload) || !Array.isArray(payload.data)) {
    return [];
  }

  return payload.data.flatMap((candidate) => {
    if (!isRecord(candidate)) {
      return [];
    }

    const reports = Array.isArray(candidate.atisinfo)
      ? candidate.atisinfo
      : Array.isArray(candidate.atisInfo)
        ? candidate.atisInfo
        : [];
    const validReports = reports.filter(
      (report): report is string => typeof report === "string",
    );

    return [
      {
        location:
          typeof candidate.location === "string" ? candidate.location : "",
        atisinfo: validReports,
      },
    ];
  });
}

function normalizeResponseAirport(value: string): string | undefined {
  const normalized = value.trim().toUpperCase();
  return /^[A-Z0-9]{4}$/.test(normalized) ? normalized : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAuthHttpError(error: unknown): boolean {
  return (
    error instanceof SwimHttpError &&
    (error.status === 401 || error.status === 403)
  );
}
