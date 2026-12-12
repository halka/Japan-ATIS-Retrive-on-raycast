import type { AirportAtisGroup, AtisMessage } from "./types";

/** Keeps each airport in one display group, even if SWIM returns duplicate entries. */
export function groupAtisByAirport(
  groups: AirportAtisGroup[],
): AirportAtisGroup[] {
  const grouped = new Map<string, AirportAtisGroup>();

  for (const group of groups) {
    const key = group.airport.trim().toUpperCase();
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, group);
      continue;
    }

    if (group.messages.length === 0) continue;

    const messages = uniqueMessages([...existing.messages, ...group.messages]);
    grouped.set(key, {
      airport: existing.airport,
      status: "ok",
      messages,
    });
  }

  return [...grouped.values()];
}

function uniqueMessages(messages: AtisMessage[]): AtisMessage[] {
  const seen = new Set<string>();
  return messages.filter((message) => {
    if (seen.has(message.rawText)) return false;
    seen.add(message.rawText);
    return true;
  });
}
