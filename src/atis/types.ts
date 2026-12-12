import type { SwimSession } from "../swim/types";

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
