# SWIMATIS

SWIMATIS is a Raycast extension for retrieving and reading digital ATIS reports from the JCAB SWIM Web API.

## Setup

1. Install the extension in Raycast.
2. Open the extension preferences and enter your SWIM User ID and Password.
3. Optionally set Default Airports and Reports per Airport.
4. Run **JCAB ATIS**.

The command accepts comma-separated ICAO airport codes, such as `RJTT, RJAA, RJCH`. You can also enter airport codes in the search bar to fetch a new set or filter loaded reports. Airport codes must be four letters. Reports per airport can be set from 1 to 50.

## Features

- View reports grouped by airport, with the latest report marked in the list.
- See each report's information code, issue time, and ATIS text.
- Copy one report, all reports for an airport, or all fetched reports.
- Refresh the current airports or change airports and report count from the action menu.
- Reuse the last airport list and report count on the next launch.

The extension stores SWIM session values and the last request settings in Raycast LocalStorage. Credentials are read from the extension preferences.

## Development

```sh
npm install
npm run dev
```

Build and lint the extension with:

```sh
npm run build
npm run lint
```

Run the ATIS parsing and client tests with:

```sh
npm test
```
