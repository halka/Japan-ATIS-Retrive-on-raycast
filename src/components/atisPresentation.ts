import { Color, Icon, List } from "@raycast/api";
import type { AirportAtisGroup, AtisMessage } from "../atis";

const MARKDOWN_SPECIAL_CHARACTERS = new Set([
  "\\",
  "`",
  "*",
  "_",
  "{",
  "}",
  "[",
  "]",
  "(",
  ")",
  "#",
  "+",
  "-",
  ".",
  "!",
  "|",
]);

export function sectionSubtitle(group: AirportAtisGroup): string {
  if (group.status !== "ok") {
    return group.status === "unknown_airport" ? "Unknown code" : "No ATIS";
  }

  const latest = group.messages[0];
  const countLabel = `${group.messages.length} report${group.messages.length === 1 ? "" : "s"}`;
  if (!latest) return countLabel;
  if (latest.isClosed) return `CLOSE • ${countLabel}`;
  if (latest.informationCode && latest.informationCode !== "🚫") {
    return `Info ${latest.informationCode} • ${countLabel}`;
  }
  return countLabel;
}

export function itemTitle(message: AtisMessage): string {
  if (message.isClosed) return "CLOSE";
  if (message.informationCode) return message.informationCode;
  return "ATIS";
}

export function formatIssueTime(message: AtisMessage): string {
  const utc = message.issueTimeGroup;
  const local = message.issuedAtIso
    ? new Intl.DateTimeFormat("sv-SE", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(message.issuedAtIso))
    : null;
  if (utc && local) return `${utc} (${local})`;
  return utc ?? local ?? "Unavailable";
}

export function itemIcon(
  message: AtisMessage,
  index: number,
): List.Item.Props["icon"] {
  if (message.isClosed) {
    return { source: Icon.XMarkCircle, tintColor: Color.Red };
  }
  if (index === 0) {
    return { source: Icon.CheckCircle, tintColor: Color.Green };
  }
  return { source: Icon.Document, tintColor: Color.SecondaryText };
}

export function itemAccessories(
  message: AtisMessage,
  index: number,
): List.Item.Accessory[] {
  const accessories: List.Item.Accessory[] = [];
  if (message.isClosed) {
    accessories.push({ tag: { value: "CLOSE", color: Color.Red } });
  } else if (index === 0) {
    accessories.push({ tag: { value: "Latest", color: Color.Green } });
  }
  if (message.issuedAtIso) {
    accessories.push({
      date: new Date(message.issuedAtIso),
      tooltip: `Issued: ${new Date(message.issuedAtIso).toUTCString()}`,
    });
  }
  return accessories;
}

export function formatAllGroupsForClipboard(
  groups: AirportAtisGroup[],
): string {
  return groups
    .filter((group) => group.messages.length > 0)
    .map(
      (group) =>
        `=== ${group.airport} ===\n\n${group.messages.map((message) => message.rawText).join("\n\n---\n\n")}`,
    )
    .join("\n\n");
}

export function formatAtisDetailMarkdown(message: AtisMessage): string {
  const codeFence = codeFenceFor(message.rawText);
  return `### ${escapeMarkdownText(message.airport)}  ${escapeMarkdownText(itemTitle(message))}\n\n**Issued** ${escapeMarkdownText(formatIssueTime(message))}\n\n${codeFence}text\n${message.rawText}\n${codeFence}`;
}

export function formatAtisStatusMarkdown(
  airport: string,
  statusMessage: string,
): string {
  return `### ${escapeMarkdownText(airport)}\n\n${escapeMarkdownText(statusMessage)}`;
}

function codeFenceFor(text: string): string {
  let longestRun = 0;
  let currentRun = 0;
  for (const character of text) {
    if (character === "`") {
      currentRun += 1;
      longestRun = Math.max(longestRun, currentRun);
    } else {
      currentRun = 0;
    }
  }
  return "`".repeat(Math.max(3, longestRun + 1));
}

function escapeMarkdownText(value: string): string {
  return [...value]
    .map((character) => {
      if (character === "&") return "&amp;";
      if (character === "<") return "&lt;";
      if (character === ">") return "&gt;";
      return MARKDOWN_SPECIAL_CHARACTERS.has(character)
        ? `\\${character}`
        : character;
    })
    .join("");
}
