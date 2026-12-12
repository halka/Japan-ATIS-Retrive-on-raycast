"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// src/atis.test.ts
var import_strict = __toESM(require("node:assert/strict"));
var import_node_test = __toESM(require("node:test"));

// src/swim/client.ts
var DEFAULT_AUTH_BASE_URL = "https://top.swim.mlit.go.jp";
var DEFAULT_DATA_BASE_URL = "https://web.swim.mlit.go.jp";
var LOGIN_PATH = "/swim/webapi/login";
var ATIS_PATH = "/f2atrq/web/FLV402001";
var LOCATION_PATTERN = /^[A-Z0-9]{4}$/;
var MIN_DISPLAY_COUNT = 1;
var MAX_DISPLAY_COUNT = 50;
var SwimHttpError = class extends Error {
  status;
  operation;
  constructor(operation, status, statusText) {
    const suffix = statusText ? ` ${statusText}` : "";
    super(`${operation} failed with HTTP ${status}${suffix}.`);
    this.name = "SwimHttpError";
    this.status = status;
    this.operation = operation;
  }
};
var SwimSessionExpiredError = class extends Error {
  constructor(message = "SWIM session expired or redirected to login.") {
    super(message);
    this.name = "SwimSessionExpiredError";
  }
};
var SwimClient = class {
  authBaseUrl;
  dataBaseUrl;
  fetchFn;
  session;
  constructor(options = {}) {
    this.authBaseUrl = normalizeBaseUrl(
      options.authBaseUrl ?? DEFAULT_AUTH_BASE_URL
    );
    this.dataBaseUrl = normalizeBaseUrl(
      options.dataBaseUrl ?? DEFAULT_DATA_BASE_URL
    );
    this.fetchFn = options.fetch ?? fetch;
    this.session = options.session ? validateAndCopySession(options.session) : void 0;
  }
  setSession(session) {
    this.session = validateAndCopySession(session);
  }
  clearSession() {
    this.session = void 0;
  }
  getSession() {
    return this.session ? { ...this.session } : void 0;
  }
  isAuthenticated() {
    return this.session !== void 0;
  }
  getCookieHeader() {
    const session = this.session;
    return session ? `MSMSI=${session.MSMSI}; MSMAI=${session.MSMAI}` : void 0;
  }
  async login(credentials) {
    const validatedCredentials = validateCredentials(credentials);
    const response = await this.fetchFn(`${this.authBaseUrl}${LOGIN_PATH}`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json; charset=UTF-8"
      },
      body: JSON.stringify(validatedCredentials)
    });
    assertSuccessfulResponse(response, "Login");
    const session = await extractSession(response);
    this.session = session;
    return { ...session };
  }
  /**
   * Calls the SWIM ATIS Information Request API and returns the decoded JSON
   * without renaming, filtering, validating, or reshaping response fields.
   */
  async getAtis(options) {
    const cookie = this.getCookieHeader();
    if (!cookie) {
      throw new Error(
        "Authentication required. Call login() or setSession() first."
      );
    }
    const query = createAtisQuery(options);
    const expectedUrlPrefix = `${this.dataBaseUrl}${ATIS_PATH}`;
    const response = await this.fetchFn(`${expectedUrlPrefix}?${query}`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        Cookie: cookie
      }
    });
    if (response.status === 401 || response.status === 403) {
      throw new SwimSessionExpiredError(
        `ATIS request failed with HTTP ${response.status}.`
      );
    }
    assertSuccessfulResponse(response, "ATIS request");
    if (response.url) {
      const expectedUrl = new URL(expectedUrlPrefix);
      const actualUrl = new URL(response.url);
      if (actualUrl.protocol !== expectedUrl.protocol || actualUrl.host !== expectedUrl.host || actualUrl.pathname !== expectedUrl.pathname) {
        throw new SwimSessionExpiredError(
          "ATIS request was redirected away from the ATIS endpoint."
        );
      }
    }
    const rawText = await response.text();
    if (rawText.trimStart().startsWith("<")) {
      throw new SwimSessionExpiredError(
        "ATIS endpoint returned HTML instead of JSON."
      );
    }
    return JSON.parse(rawText);
  }
};
function validateCredentials(credentials) {
  const id = credentials?.id?.trim();
  if (!id) {
    throw new TypeError("credentials.id is required.");
  }
  if (typeof credentials.password !== "string" || !credentials.password) {
    throw new TypeError("credentials.password is required.");
  }
  return { id, password: credentials.password };
}
function createAtisQuery(options) {
  const { locations, dispcnt } = validateAtisOptions(options);
  return new URLSearchParams({
    location: locations.join(","),
    dispcnt: String(dispcnt)
  }).toString();
}
function validateAtisOptions(options) {
  if (!options || options.location === void 0 || options.location === null) {
    throw new TypeError("location is required.");
  }
  const rawLocations = Array.isArray(options.location) ? options.location : options.location.split(",");
  const locations = rawLocations.map((value) => value.trim().toUpperCase());
  if (locations.length === 0 || locations.some((value) => !value)) {
    throw new TypeError(
      "location must contain at least one ICAO aerodrome code."
    );
  }
  const invalidLocation = locations.find(
    (value) => !LOCATION_PATTERN.test(value)
  );
  if (invalidLocation) {
    throw new RangeError(
      `location must contain four-character ICAO aerodrome codes: ${invalidLocation}`
    );
  }
  if (!Number.isInteger(options.dispcnt) || options.dispcnt < MIN_DISPLAY_COUNT || options.dispcnt > MAX_DISPLAY_COUNT) {
    throw new RangeError(
      `dispcnt must be an integer from ${MIN_DISPLAY_COUNT} through ${MAX_DISPLAY_COUNT}.`
    );
  }
  return { locations, dispcnt: options.dispcnt };
}
async function extractSession(response) {
  const values = parseSetCookieValues(readSetCookieHeaders(response.headers));
  if (!values.has("MSMSI") || !values.has("MSMAI")) {
    await mergeSessionValuesFromJson(response, values);
  }
  return validateAndCopySession({
    MSMSI: values.get("MSMSI") ?? "",
    MSMAI: values.get("MSMAI") ?? ""
  });
}
function parseSetCookieValues(cookies) {
  const values = /* @__PURE__ */ new Map();
  for (const cookie of cookies) {
    const firstPart = cookie.split(";", 1)[0]?.trim();
    const separator = firstPart?.indexOf("=") ?? -1;
    if (!firstPart || separator < 1) continue;
    values.set(
      firstPart.slice(0, separator).trim(),
      firstPart.slice(separator + 1).trim()
    );
  }
  return values;
}
async function mergeSessionValuesFromJson(response, values) {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return;
  const body = await response.json();
  if (typeof body.MSMSI === "string") values.set("MSMSI", body.MSMSI);
  if (typeof body.MSMAI === "string") values.set("MSMAI", body.MSMAI);
}
function readSetCookieHeaders(headers) {
  const extendedHeaders = headers;
  if (typeof extendedHeaders.getSetCookie === "function") {
    return extendedHeaders.getSetCookie();
  }
  const value = headers.get("set-cookie");
  return value ? value.split(/,(?=[^;]*=)/) : [];
}
function validateAndCopySession(session) {
  if (!session || typeof session.MSMSI !== "string" || !session.MSMSI) {
    throw new TypeError("session.MSMSI is required.");
  }
  if (typeof session.MSMAI !== "string" || !session.MSMAI) {
    throw new TypeError("session.MSMAI is required.");
  }
  return { MSMSI: session.MSMSI, MSMAI: session.MSMAI };
}
function assertSuccessfulResponse(response, operation) {
  if (!response.ok) {
    throw new SwimHttpError(operation, response.status, response.statusText);
  }
}
function normalizeBaseUrl(value) {
  const normalized = value.trim().replace(/\/+$/, "");
  if (!normalized) {
    throw new TypeError("Base URL must not be empty.");
  }
  return normalized;
}

// src/atis.ts
var SwimServiceError = class extends Error {
  code;
  description;
  constructor(code, description) {
    super(formatSwimServiceError(code, description));
    this.name = "SwimServiceError";
    this.code = code;
    this.description = description;
  }
};
function formatSwimServiceError(code, description) {
  switch (code) {
    case "1":
      return "No ATIS information available.";
    case "2":
      return "Airport ICAO code is required.";
    case "3":
      return "Display count is required.";
    case "4":
      return description ? `Unknown airport code: ${description}` : "Unknown airport code.";
    case "5":
      return "Airport limit exceeded.";
    case "6":
      return description ? `Invalid display count: ${description}` : "Invalid display count (must be 1-50).";
    case "99":
      return "Unexpected SWIM service error.";
    default:
      return description ? `SWIM service error (${code}): ${description}` : `SWIM service error (${code}).`;
  }
}
function normalizeLocations(input) {
  const seen = /* @__PURE__ */ new Set();
  const tokens = input.toUpperCase().split(/[,、\s]+/).map((token) => token.trim()).filter(Boolean);
  const result = [];
  for (const token of tokens) {
    if (/^[A-Z]{4}$/.test(token) && !seen.has(token)) {
      seen.add(token);
      result.push(token);
    }
  }
  return result;
}
function clampDisplayCount(value, fallback = 5) {
  const parsed = typeof value === "number" ? value : Number.parseInt(String(value ?? "").trim(), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(Math.max(Math.trunc(parsed), 1), 50);
}
function stripSurroundingPunctuation(token) {
  return token.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}
function isAtisClosed(rawText) {
  return rawText.split(/\s+/).map((token) => stripSurroundingPunctuation(token).toUpperCase()).includes("CLOSE");
}
function extractInformationCode(rawText, closed = isAtisClosed(rawText)) {
  if (closed) {
    return null;
  }
  const firstLine = rawText.split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 0);
  if (!firstLine) {
    return "\u{1F6AB}";
  }
  const tokens = firstLine.split(/\s+/);
  const lastToken = tokens[tokens.length - 1];
  return lastToken && lastToken.length === 1 ? lastToken : "\u{1F6AB}";
}
function extractIssueTimeGroup(rawText) {
  const tokens = rawText.split(/\s+/);
  for (const rawToken of tokens) {
    const token = stripSurroundingPunctuation(rawToken).toUpperCase();
    if (/^\d{6}Z$/.test(token)) {
      return token;
    }
  }
  return null;
}
function parseIssueDate(issueTimeGroup, referenceDate = /* @__PURE__ */ new Date()) {
  if (!issueTimeGroup || !/^\d{6}Z$/i.test(issueTimeGroup)) {
    return null;
  }
  const day = Number.parseInt(issueTimeGroup.slice(0, 2), 10);
  const hour = Number.parseInt(issueTimeGroup.slice(2, 4), 10);
  const minute = Number.parseInt(issueTimeGroup.slice(4, 6), 10);
  if (day < 1 || day > 31 || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }
  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth();
  let bestDate = null;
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
        0
      )
    );
    if (candidate.getUTCFullYear() !== monthStart.getUTCFullYear() || candidate.getUTCMonth() !== monthStart.getUTCMonth() || candidate.getUTCDate() !== day || candidate.getUTCHours() !== hour || candidate.getUTCMinutes() !== minute) {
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
function parseAtisMessage(airport, rawText, index, referenceDate = /* @__PURE__ */ new Date()) {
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
    isClosed: closed
  };
}
function hashText(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
async function fetchAtisReports({
  credentials,
  locations,
  displayCount,
  client = new SwimClient(),
  cachedSession
}) {
  if (locations.length === 0) {
    throw new Error(
      "Enter at least one 4-letter ICAO airport code (e.g. RJTT)."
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
  const fetchSingleLocation = async (location) => {
    try {
      return await client.getAtis({ location, dispcnt: count });
    } catch (error) {
      if (usedCachedSession && (error instanceof SwimSessionExpiredError || isAuthHttpError(error))) {
        usedCachedSession = false;
        client.clearSession();
        await client.login(credentials);
        return await client.getAtis({
          location,
          dispcnt: count
        });
      }
      throw error;
    }
  };
  const groups = [];
  const now = /* @__PURE__ */ new Date();
  let totalMessages = 0;
  let firstDeferredError;
  for (const requestedLocation of locations) {
    let payload;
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
        messages: []
      });
      continue;
    }
    const result = payload?.error_info?.[0];
    if (!result) {
      const err = new Error(
        `Invalid SWIM response for ${requestedLocation}: missing error_info.`
      );
      firstDeferredError ??= err;
      groups.push({
        airport: requestedLocation,
        status: "error",
        statusMessage: err.message,
        messages: []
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
            messages: []
          });
          break;
        }
        for (const entry of entries) {
          const airportCode = entry.location || requestedLocation;
          const rawReports = entry.atisinfo ?? entry.atisInfo ?? [];
          const messages = rawReports.map(
            (rawText, index) => parseAtisMessage(airportCode, rawText, index, now)
          );
          totalMessages += messages.length;
          groups.push({
            airport: airportCode,
            status: messages.length > 0 ? "ok" : "no_data",
            statusMessage: messages.length > 0 ? void 0 : "No ATIS reports returned.",
            messages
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
            result.error_description
          ),
          messages: []
        });
        break;
      case "4":
        groups.push({
          airport: requestedLocation,
          status: "unknown_airport",
          statusMessage: formatSwimServiceError(
            result.error_code,
            result.error_description || requestedLocation
          ),
          messages: []
        });
        break;
      default:
        throw new SwimServiceError(result.error_code, result.error_description);
    }
  }
  if (totalMessages === 0 && firstDeferredError && groups.every((group) => group.status === "error")) {
    throw firstDeferredError;
  }
  const session = client.getSession();
  if (!session) {
    throw new Error("SWIM session is unavailable.");
  }
  return {
    groups,
    session,
    fetchedAtIso: now.toISOString()
  };
}
function isAuthHttpError(error) {
  return error instanceof SwimHttpError && (error.status === 401 || error.status === 403);
}

// src/atis.test.ts
var sampleSession = { MSMSI: "session-id", MSMAI: "auth-id" };
function jsonResponse(body, init = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", ...init.headers ?? {} },
    ...init
  });
}
(0, import_node_test.default)("SwimClient.login trims ID and extracts MSMSI and MSMAI cookies", async () => {
  let requestBody = "";
  const headers = new Headers({ "Content-Type": "application/json" });
  headers.append("Set-Cookie", "MSMSI=one; Path=/; Secure; HttpOnly");
  headers.append("Set-Cookie", "MSMAI=two; Path=/; Secure; HttpOnly");
  const client = new SwimClient({
    fetch: async (_input, init) => {
      requestBody = String(init?.body);
      return new Response("{}", { status: 200, headers });
    }
  });
  const session = await client.login({
    id: " user@example.com ",
    password: "secret"
  });
  import_strict.default.deepEqual(session, { MSMSI: "one", MSMAI: "two" });
  import_strict.default.deepEqual(JSON.parse(requestBody), {
    id: "user@example.com",
    password: "secret"
  });
});
(0, import_node_test.default)("SwimClient.getAtis sends Cookie header and returns unmodified JSON", async () => {
  const payload = {
    error_info: [{ error_code: "0", error_description: "" }],
    data: [{ location: "RJTT", atisinfo: ["RJTT ATIS INFO A 120900Z"] }]
  };
  let requestedUrl = "";
  let requestedCookie = "";
  const client = new SwimClient({
    session: sampleSession,
    fetch: async (input, init) => {
      requestedUrl = String(input);
      requestedCookie = (init?.headers).Cookie;
      return jsonResponse(payload);
    }
  });
  const result = await client.getAtis({
    location: ["rjtt", "RJAA"],
    dispcnt: 5
  });
  import_strict.default.equal(
    requestedUrl,
    "https://web.swim.mlit.go.jp/f2atrq/web/FLV402001?location=RJTT%2CRJAA&dispcnt=5"
  );
  import_strict.default.equal(requestedCookie, "MSMSI=session-id; MSMAI=auth-id");
  import_strict.default.deepEqual(result, payload);
});
(0, import_node_test.default)("SwimClient.getAtis throws SwimSessionExpiredError on HTML or 401/403", async () => {
  const htmlClient = new SwimClient({
    session: sampleSession,
    fetch: async () => new Response("<html>Login</html>", { status: 200 })
  });
  await import_strict.default.rejects(
    htmlClient.getAtis({ location: "RJTT", dispcnt: 1 }),
    SwimSessionExpiredError
  );
  const forbiddenClient = new SwimClient({
    session: sampleSession,
    fetch: async () => new Response("{}", { status: 403, statusText: "Forbidden" })
  });
  await import_strict.default.rejects(
    forbiddenClient.getAtis({ location: "RJTT", dispcnt: 1 }),
    SwimSessionExpiredError
  );
});
(0, import_node_test.default)("normalizeLocations parses commas, Japanese commas, whitespace, deduplicates, and filters invalid codes", () => {
  import_strict.default.deepEqual(normalizeLocations("rjtt, rjaa\u3001rjch  RJTT  1234 RJ8"), [
    "RJTT",
    "RJAA",
    "RJCH"
  ]);
});
(0, import_node_test.default)("clampDisplayCount enforces 1..50 integer range", () => {
  import_strict.default.equal(clampDisplayCount(void 0), 5);
  import_strict.default.equal(clampDisplayCount("0"), 1);
  import_strict.default.equal(clampDisplayCount("99"), 50);
  import_strict.default.equal(clampDisplayCount("12"), 12);
});
(0, import_node_test.default)("parseAtisMessage extracts information code, issue time, and CLOSE state", () => {
  const refDate = /* @__PURE__ */ new Date("2026-12-12T09:30:00Z");
  const normal = parseAtisMessage(
    "RJTT",
    "TOKYO INTL ATIS INFO K\n120900Z 34012KT 9999 FEW030 14/04 Q1018",
    0,
    refDate
  );
  import_strict.default.equal(normal.informationCode, "K");
  import_strict.default.equal(normal.issueTimeGroup, "120900Z");
  import_strict.default.equal(normal.issuedAtIso, "2026-12-12T09:00:00.000Z");
  import_strict.default.equal(normal.isClosed, false);
  const closed = parseAtisMessage(
    "RJCH",
    "HAKODATE ATIS\n120900Z CLOSE",
    0,
    refDate
  );
  import_strict.default.equal(closed.isClosed, true);
  import_strict.default.equal(closed.informationCode, null);
  import_strict.default.equal(closed.issueTimeGroup, "120900Z");
});
(0, import_node_test.default)("parseIssueDate picks nearest valid UTC month", () => {
  const jan1 = /* @__PURE__ */ new Date("2026-01-01T01:00:00Z");
  const dec31 = parseIssueDate("312330Z", jan1);
  import_strict.default.equal(dec31?.toISOString(), "2025-12-31T23:30:00.000Z");
});
(0, import_node_test.default)("fetchAtisReports re-authenticates automatically when cached session expires", async () => {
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
        data: [{ location: "RJTT", atisinfo: ["RJTT ATIS INFO A\n120900Z"] }]
      });
    }
  });
  const result = await fetchAtisReports({
    credentials: { id: "pilot@example.com", password: "secret" },
    locations: ["RJTT"],
    displayCount: 5,
    client,
    cachedSession: { MSMSI: "stale", MSMAI: "stale" }
  });
  import_strict.default.equal(loginCalls, 1);
  import_strict.default.equal(atisAttempts, 2);
  import_strict.default.deepEqual(result.session, {
    MSMSI: "fresh-msmsi",
    MSMAI: "fresh-msmai"
  });
  import_strict.default.equal(result.groups[0]?.airport, "RJTT");
  import_strict.default.equal(result.groups[0]?.messages[0]?.informationCode, "A");
});
(0, import_node_test.default)("fetchAtisReports handles per-airport error codes 1 and 4 without dropping other airports", async () => {
  const client = new SwimClient({
    session: sampleSession,
    fetch: async (input) => {
      const url = new URL(String(input));
      const loc = url.searchParams.get("location");
      if (loc === "RJTT") {
        return jsonResponse({
          error_info: [{ error_code: "0", error_description: "" }],
          data: [{ location: "RJTT", atisinfo: ["RJTT ATIS INFO B\n120915Z"] }]
        });
      }
      if (loc === "RJXX") {
        return jsonResponse({
          error_info: [{ error_code: "4", error_description: "RJXX" }]
        });
      }
      return jsonResponse({
        error_info: [{ error_code: "5", error_description: "" }]
      });
    }
  });
  const result = await fetchAtisReports({
    credentials: { id: "pilot@example.com", password: "secret" },
    locations: ["RJTT", "RJXX"],
    displayCount: 3,
    client,
    cachedSession: sampleSession
  });
  import_strict.default.equal(result.groups.length, 2);
  import_strict.default.equal(result.groups[0]?.status, "ok");
  import_strict.default.equal(result.groups[1]?.status, "unknown_airport");
  await import_strict.default.rejects(
    fetchAtisReports({
      credentials: { id: "pilot@example.com", password: "secret" },
      locations: ["RJYY"],
      displayCount: 3,
      client,
      cachedSession: sampleSession
    }),
    SwimServiceError
  );
});
