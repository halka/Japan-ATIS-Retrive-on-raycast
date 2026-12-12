# Retrive D-ATIS from JCAB's SWIM API

This is a Raycast extension for retrieving and reading **digital ATIS reports** from the **JCAB SWIM Web** API.

> [!WARNING]
> 航空関係者の業務利用を前提とした拡張であり、一般向けの航空情報閲覧サービスではありません。
>
> This extension targets professional aviation use and is not a public aviation information service.

## Requirements

1. A valid SWIM account
2. Access to the ATIS Information Request Service
3. Network access to the SWIM authentication and service endpoints

## Setup

1. Install the extension in Raycast.
2. Open the extension preferences and enter your SWIM User ID and Password.
3. Optionally set Default Airports and Reports per Airport.
4. Run **JCAB ATIS**.

The command accepts space- or comma-separated ICAO airport codes, such as `RJTT RJAA RJCH` or `RJTT, RJAA, RJCH`. You can also enter airport codes in the search bar to fetch a new set or filter loaded reports. Airport codes must be four letters. Reports per airport can be set from 1 to 50.

## Features

- View reports grouped by airport, with the latest report marked in the list.
- Filter the list to one airport with the airport selector.
- Use `⌘N` to cycle through airports, or `⌘0` to show all airports.
- See each report's information code, local and UTC issue times, and ATIS text.
- Press `Return` or `⌘C` to copy the selected ATIS report; copy all reports for an airport or all fetched reports from the action menu.
- Refresh the current airports or change airports and report count from the action menu.
- Re-fetch any of the 10 most recently requested airport codes from **Recent Airports**.
- Reuse the last airport list and report count on the next launch.

The extension stores SWIM session values, recent airport codes, and the last request settings in Raycast LocalStorage. Credentials are read from the extension preferences.

## Observed result presentation

A portal query for `RJCH` with multiple display items showed successive complete ATIS messages, including information identifiers `H`, `G`, and `F`.

The visible message structure included:

```text
ATIS RJCH H
M0500
(APCH)ILS Z RWY12
USING RWY 12
SHIRAKAMI APP FREQ 120.85
M
020500Z 14014KT 40KM FEW020CU SCT030CU
23/17 Q1011/A2988=
Q/TWO NINE EIGHT EIGHT
```

## Observed selectable aerodromes

The captured portal screen showed 23 selectable ICAO aerodrome location indicators. The airport-name and link columns below are reference information added to make the codes easier to identify; the API request value remains the four-character ICAO indicator.

| ICAO   | Airport                     | Official website                                              | Flightradar24                                           |
| ------ | --------------------------- | ------------------------------------------------------------- | ------------------------------------------------------- |
| `RJCC` | New Chitose                 | [Official](https://www.hokkaido-airports.com/en/new-chitose/) | [FR24](https://www.flightradar24.com/data/airports/cts) |
| `RJCH` | Hakodate                    | [Official](https://www.hokkaido-airports.com/en/hakodate/)    | [FR24](https://www.flightradar24.com/data/airports/hkd) |
| `RJSS` | Sendai                      | [Official](https://www.sendai-airport.co.jp/global/)          | [FR24](https://www.flightradar24.com/data/airports/sdj) |
| `RJAA` | Narita (Tokyo Wide Area)    | [Official](https://www.narita-airport.jp/en/)                 | [FR24](https://www.flightradar24.com/data/airports/nrt) |
| `RJTT` | Haneda (Tokyo Metropolitan) | [Official](https://tokyo-haneda.com/en/)                      | [FR24](https://www.flightradar24.com/data/airports/hnd) |
| `RJSN` | Niigata                     | [Official](https://www.niigata-airport.gr.jp/?lang=en)        | [FR24](https://www.flightradar24.com/data/airports/kij) |
| `RJGG` | Chubu Centrair (Nagoya)     | [Official](https://www.centrair.jp/en/)                       | [FR24](https://www.flightradar24.com/data/airports/ngo) |
| `RJOO` | Itami (Osaka)               | [Official](https://www.osaka-airport.co.jp/en/)               | [FR24](https://www.flightradar24.com/data/airports/itm) |
| `RJBB` | Kansai (Osaka)              | [Official](https://www.kansai-airport.or.jp/en/)              | [FR24](https://www.flightradar24.com/data/airports/kix) |
| `RJBE` | Kobe                        | [Official](https://www.kairport.co.jp/en/)                    | [FR24](https://www.flightradar24.com/data/airports/ukb) |
| `RJOA` | Hiroshima                   | [Official](https://www.hij.airport.jp/en/)                    | [FR24](https://www.flightradar24.com/data/airports/hij) |
| `RJOT` | Takamatsu                   | [Official](https://www.takamatsu-airport.com/)                | [FR24](https://www.flightradar24.com/data/airports/tak) |
| `RJOM` | Matsuyama                   | [Official](https://www.matsuyama-airport.co.jp/)              | [FR24](https://www.flightradar24.com/data/airports/myj) |
| `RJOK` | Kochi                       | [Official](https://www.kochiap.co.jp/)                        | [FR24](https://www.flightradar24.com/data/airports/kcz) |
| `RJFF` | Fukuoka                     | [Official](https://www.fukuoka-airport.jp/en/)                | [FR24](https://www.flightradar24.com/data/airports/fuk) |
| `RJFS` | Saga                        | [Official](https://saga-ab.jp/)                               | [FR24](https://www.flightradar24.com/data/airports/hsg) |
| `RJFU` | Nagasaki                    | [Official](https://www.nagasaki-airport.jp/en/)               | [FR24](https://www.flightradar24.com/data/airports/ngs) |
| `RJFT` | Kumamoto                    | [Official](https://www.kumamoto-airport.co.jp/)               | [FR24](https://www.flightradar24.com/data/airports/kmj) |
| `RJFO` | Oita Airport                | [Official](https://www.oita-airport.jp/)                      | [FR24](https://www.flightradar24.com/data/airports/oit) |
| `RJFM` | Miyazaki                    | [Official](https://www.miyazaki-airport.co.jp/)               | [FR24](https://www.flightradar24.com/data/airports/kmi) |
| `RJFK` | Kagoshima                   | [Official](https://www.koj-ab.co.jp/en/)                      | [FR24](https://www.flightradar24.com/data/airports/koj) |
| `ROAH` | Naha                        | [Official](https://www.naha-airport.co.jp/en/)                | [FR24](https://www.flightradar24.com/data/airports/oka) |
| `ROIG` | Ishigaki                    | [Official](https://www.ishigaki-airport.co.jp/)               | [FR24](https://www.flightradar24.com/data/airports/isg) |

## Reference sources

- SWIM portal: https://top.swim.mlit.go.jp/swim/
- SWIM service list: https://top.swim.mlit.go.jp/swim/servicelist
- SWIM FAQ: https://top.swim.mlit.go.jp/swim/help
- MLIT Civil Aviation Bureau, SWIM Service API Integration Specification, Appendix 07 — ATIS Information Request Service, Ver. 1.0.1, 2025-05-30
- Flightradar24 airport information pages (third-party operational reference)

## Contribute

Welcome!

## Author

halka

[Website -> RJCH.JP](rjch.jp)

## Development

### Removes the previous `dist` output before building:
```sh
npm run build:clean
```
### Run:
```sh
npm install
npm run dev
```

### Build and lint the extension with:

```sh
npm run build
npm run build:clean
npm run lint
```

### Run the ATIS parsing and client tests with:

```sh
npm test
```
