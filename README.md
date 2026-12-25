# Anime Hub GR v1.0

A starter Stremio-protocol catalog addon intended for Android users and Stremio-compatible clients such as Nuvio.

## What this version does

- Shows a "currently airing" anime catalog.
- Supports text search.
- Opens anime metadata from the catalog.
- Shows source links in the metadata description:
  - An1me homepage.
  - The user-provided One Piece Episode 1180 example.
  - The user-provided Sick-Fansubs project page.

## Important limitations

This is **catalog + outbound links only**. It does not scrape either site, extract embedded-player URLs, retrieve magnet links, or play episodes inside Stremio/Nuvio. The An1me and Sick-Fansubs links supplied by the user are included as source destinations, not verified per-title matches. The Jikan API supplies anime metadata and is a third-party public API; availability and rate limits may vary.

## Requirements

- Node.js 18 or newer (for built-in `fetch`).
- A public HTTPS host for installation on Android devices.

## Run locally

```bash
npm install
npm start
```

Open `http://localhost:7000/manifest.json` to check the manifest. For a phone on the same Wi-Fi, use the computer's LAN IP instead of `localhost`. Android apps generally need a reachable server; `localhost` on the phone is the phone itself.

## Deploy

Deploy this Node.js project to a host that supports persistent Node.js web services and HTTPS. Set the start command to `npm start`. The final install address will be:

`https://YOUR-HOST/manifest.json`

Install that URL in Stremio and, if Nuvio's addon manager accepts Stremio manifests, add the same URL there.

## Next development step

Implement source-specific, permitted link matching only after confirming each site's public search/project structure and usage permissions. Do not treat a site's homepage or a single project page as a verified episode link.
