import { LocalStorage } from "@raycast/api";
import { normalizeLocations } from "./atis";

const RECENT_AIRPORTS_KEY = "swimatis:recentAirports";
const MAX_RECENT_AIRPORTS = 10;
let writeQueue: Promise<void> = Promise.resolve();

export async function loadRecentAirports(): Promise<string[]> {
  const stored = await LocalStorage.getItem<string>(RECENT_AIRPORTS_KEY);
  if (!stored) return [];

  try {
    const parsed: unknown = JSON.parse(stored);
    if (Array.isArray(parsed)) {
      return normalizeLocations(
        parsed
          .filter((value): value is string => typeof value === "string")
          .join(","),
      ).slice(0, MAX_RECENT_AIRPORTS);
    }
  } catch {
    // Accept a plain code or comma-separated list from an older stored value.
  }

  return normalizeLocations(stored).slice(0, MAX_RECENT_AIRPORTS);
}

export function rememberAirports(airports: string[]): Promise<string[]> {
  const operation = writeQueue.then(async () => {
    const existing = await loadRecentAirports();
    const recent = normalizeLocations(
      [...airports, ...existing].join(","),
    ).slice(0, MAX_RECENT_AIRPORTS);
    await LocalStorage.setItem(RECENT_AIRPORTS_KEY, JSON.stringify(recent));
    return recent;
  });
  writeQueue = operation.then(
    () => undefined,
    () => undefined,
  );
  return operation;
}
