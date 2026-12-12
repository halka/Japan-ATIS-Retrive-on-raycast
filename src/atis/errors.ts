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
