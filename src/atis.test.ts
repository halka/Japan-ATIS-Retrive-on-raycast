import assert from "node:assert/strict";
import test from "node:test";
import {
  clampDisplayCount,
  fetchAtisReports,
  normalizeLocations,
  parseAtisMessage,
  parseIssueDate,
  SwimServiceError,
} from "./atis";
import { SwimClient, SwimSessionExpiredError } from "./swim/client";

const sampleSession = { MSMSI: "session-id", MSMAI: "auth-id" };

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
    ...init,
  });
}

test("SwimClient.login trims ID and extracts MSMSI and MSMAI cookies", async () => {
  let requestBody = "";
  const headers = new Headers({ "Content-Type": "application/json" });
  headers.append("Set-Cookie", "MSMSI=one; Path=/; Secure; HttpOnly");
  headers.append("Set-Cookie", "MSMAI=two; Path=/; Secure; HttpOnly");

  const client = new SwimClient({
    fetch: async (_input, init) => {
      requestBody = String(init?.body);
      return new Response("{}", { status: 200, headers });
    },
  });

  const session = await client.login({
    id: " user@example.com ",
    password: "secret",
  });
  assert.deepEqual(session, { MSMSI: "one", MSMAI: "two" });
  assert.deepEqual(JSON.parse(requestBody), {
    id: "user@example.com",
    password: "secret",
  });
});

test("SwimClient.getAtis sends Cookie header and returns unmodified JSON", async () => {
  const payload = {
    error_info: [{ error_code: "0", error_description: "" }],
    data: [{ location: "RJTT", atisinfo: ["RJTT ATIS INFO A 120900Z"] }],
  };

  let requestedUrl = "";
  let requestedCookie = "";
  const client = new SwimClient({
    session: sampleSession,
    fetch: async (input, init) => {
      requestedUrl = String(input);
      requestedCookie = (init?.headers as Record<string, string>).Cookie;
      return jsonResponse(payload);
    },
  });

  const result = await client.getAtis({
    location: ["rjtt", "RJAA"],
    dispcnt: 5,
  });
  assert.equal(
    requestedUrl,
    "https://web.swim.mlit.go.jp/f2atrq/web/FLV402001?location=RJTT%2CRJAA&dispcnt=5",
  );
  assert.equal(requestedCookie, "MSMSI=session-id; MSMAI=auth-id");
  assert.deepEqual(result, payload);
});

test("SwimClient.getAtis throws SwimSessionExpiredError on HTML or 401/403", async () => {
  const htmlClient = new SwimClient({
    session: sampleSession,
    fetch: async () => new Response("<html>Login</html>", { status: 200 }),
  });
  await assert.rejects(
    htmlClient.getAtis({ location: "RJTT", dispcnt: 1 }),
    SwimSessionExpiredError,
  );

  const forbiddenClient = new SwimClient({
    session: sampleSession,
    fetch: async () =>
      new Response("{}", { status: 403, statusText: "Forbidden" }),
  });
  await assert.rejects(
    forbiddenClient.getAtis({ location: "RJTT", dispcnt: 1 }),
    SwimSessionExpiredError,
  );
});

test("normalizeLocations parses commas, Japanese commas, whitespace, deduplicates, and filters invalid codes", () => {
  assert.deepEqual(normalizeLocations("rjtt, rjaa、rjch  RJTT  1234 RJ8"), [
    "RJTT",
    "RJAA",
    "RJCH",
  ]);
});

test("clampDisplayCount enforces 1..50 integer range", () => {
  assert.equal(clampDisplayCount(undefined), 5);
  assert.equal(clampDisplayCount("0"), 1);
  assert.equal(clampDisplayCount("99"), 50);
  assert.equal(clampDisplayCount("12"), 12);
});

test("parseAtisMessage extracts information code, issue time, and CLOSE state", () => {
  const refDate = new Date("2026-12-12T09:30:00Z");
  const normal = parseAtisMessage(
    "RJTT",
    "TOKYO INTL ATIS INFO K\n120900Z 34012KT 9999 FEW030 14/04 Q1018",
    0,
    refDate,
  );
  assert.equal(normal.informationCode, "K");
  assert.equal(normal.issueTimeGroup, "120900Z");
  assert.equal(normal.issuedAtIso, "2026-12-12T09:00:00.000Z");
  assert.equal(normal.isClosed, false);

  const closed = parseAtisMessage(
    "RJCH",
    "HAKODATE ATIS\n120900Z CLOSE",
    0,
    refDate,
  );
  assert.equal(closed.isClosed, true);
  assert.equal(closed.informationCode, null);
  assert.equal(closed.issueTimeGroup, "120900Z");
});

test("parseIssueDate picks nearest valid UTC month", () => {
  const jan1 = new Date("2026-01-01T01:00:00Z");
  const dec31 = parseIssueDate("312330Z", jan1);
  assert.equal(dec31?.toISOString(), "2025-12-31T23:30:00.000Z");
});

test("fetchAtisReports re-authenticates automatically when cached session expires", async () => {
  let atisAttempts = 0;
  let loginCalls = 0;

  const client = new SwimClient({
    fetch: async (input) => {
      const url = String(input);
      if (url.endsWith("/swim/webapi/login")) {
        loginCalls += 1;
        const headers = new Headers({ "Content-Type": "application/json" });
        headers.append("Set-Cookie", "MSMSI=fresh-msmsi");
        headers.append("Set-Cookie", "MSMAI=fresh-msmai");
        return new Response("{}", { status: 200, headers });
      }

      atisAttempts += 1;
      if (atisAttempts === 1) {
        return new Response("<html>expired</html>", { status: 200 });
      }
      return jsonResponse({
        error_info: [{ error_code: "0", error_description: "" }],
        data: [{ location: "RJTT", atisinfo: ["RJTT ATIS INFO A\n120900Z"] }],
      });
    },
  });

  const result = await fetchAtisReports({
    credentials: { id: "pilot@example.com", password: "secret" },
    locations: ["RJTT"],
    displayCount: 5,
    client,
    cachedSession: { MSMSI: "stale", MSMAI: "stale" },
  });

  assert.equal(loginCalls, 1);
  assert.equal(atisAttempts, 2);
  assert.deepEqual(result.session, {
    MSMSI: "fresh-msmsi",
    MSMAI: "fresh-msmai",
  });
  assert.equal(result.groups[0]?.airport, "RJTT");
  assert.equal(result.groups[0]?.messages[0]?.informationCode, "A");
});

test("fetchAtisReports handles per-airport error codes 1 and 4 without dropping other airports", async () => {
  const client = new SwimClient({
    session: sampleSession,
    fetch: async (input) => {
      const url = new URL(String(input));
      const loc = url.searchParams.get("location");
      if (loc === "RJTT") {
        return jsonResponse({
          error_info: [{ error_code: "0", error_description: "" }],
          data: [{ location: "RJTT", atisinfo: ["RJTT ATIS INFO B\n120915Z"] }],
        });
      }
      if (loc === "RJXX") {
        return jsonResponse({
          error_info: [{ error_code: "4", error_description: "RJXX" }],
        });
      }
      return jsonResponse({
        error_info: [{ error_code: "5", error_description: "" }],
      });
    },
  });

  const result = await fetchAtisReports({
    credentials: { id: "pilot@example.com", password: "secret" },
    locations: ["RJTT", "RJXX"],
    displayCount: 3,
    client,
    cachedSession: sampleSession,
  });

  assert.equal(result.groups.length, 2);
  assert.equal(result.groups[0]?.status, "ok");
  assert.equal(result.groups[1]?.status, "unknown_airport");

  await assert.rejects(
    fetchAtisReports({
      credentials: { id: "pilot@example.com", password: "secret" },
      locations: ["RJYY"],
      displayCount: 3,
      client,
      cachedSession: sampleSession,
    }),
    SwimServiceError,
  );
});
