/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** User ID - SWIM Web API User ID (registered email address) */
  "userId": string,
  /** Password - SWIM Web API Password */
  "password": string,
  /** Default Airports - ICAO airport codes loaded on launch, separated by spaces or commas (e.g. RJTT RJAA RJCH) */
  "defaultLocations": string,
  /** Reports per Airport - Number of ATIS reports to retrieve per airport (1-50) */
  "displayCount": string
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `get-jcab-d-atis` command */
  export type GetJcabDAtis = ExtensionPreferences & {}
}

declare namespace Arguments {
  /** Arguments passed to the `get-jcab-d-atis` command */
  export type GetJcabDAtis = {
  /** RJTT RJAA RJCH */
  "airports": string
}
}

