# NexusAI — Obsidian Gold Theme
A theme-only update of the original NexusAI React frontend, with black and
warm charcoal surfaces, champagne-gold accents, ivory text, and muted warm-gray
secondary text. Status colors (green online, red error) remain distinct.
The existing application layout and business/chat functionality are unchanged.

## Apply
Before extracting, make sure you do not have other local customizations in the
five affected files: index.html, public/favicon.svg, src/index.css,
src/App.css, and src/components/Logo.jsx. The existing Git commit preserves the
original frontend. Stop Vite in the frontend terminal (Ctrl+C), keep the FastAPI
backend running, then extract the ZIP into the existing frontend directory:

    Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\NexusAI-Black-Gold-Theme.zip" -DestinationPath "$env:USERPROFILE\NexusAI\frontend" -Force

From the frontend directory:
    npm run build
    npm run dev

Visit localhost:5173 and inspect the welcome screen, navigation, chat composer,
responsive layout, and capability panels. The authenticated backend intentionally
rejects unauthenticated requests until the separate React login update is installed.
The theme update requires no new dependencies and contains no credentials,
environment files, API code, or authentication changes.

## Palette
- Main background #090909
- Sidebar #10100f
- Panels #151514
- Raised surface #1e1d1a
- Champagne accent #ddc18a
- Antique gold #bf9250
- Main text #f2efe8
- Muted text #bbb5aa

The source and colors have been checked. A real build and visual inspection
should be performed in the developer's local project.
