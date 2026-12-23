# NexusAI — Business Intelligence dashboard

A focused UI update for the authenticated Obsidian Gold frontend (Git checkpoint c6a1089).
Requires the new authenticated FastAPI GET /dashboard endpoint and the published n8n
Dashboard API workflow. The current API returns {status: "success", metrics: {...}}.

## Install
1. Keep FastAPI, n8n and Docker running. Stop only the Vite dev server with Ctrl+C.
2. Download NexusAI-BI-Dashboard-Update.zip to Downloads.
3. In a free PowerShell tab, extract it over the existing frontend:
   `Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\NexusAI-BI-Dashboard-Update.zip" -DestinationPath "$env:USERPROFILE\NexusAI\frontend" -Force`
4. `cd "$env:USERPROFILE\NexusAI\frontend"`
5. Optional contract test: `node --test dev-tools/dashboard-contract.test.mjs`
6. Run `npm run build` and confirm success.
7. Run `npm run dev` and open http://localhost:5173.
8. Sign in to NexusAI, and click Business Intelligence. Confirm the database snapshot
   appears, refresh it, and verify that AI Chat still opens. Sign-out clears the workspace.
   If an API fails, check the FastAPI and n8n logs without sharing any passwords or secrets.

## Implementation
- App.jsx lazily loads the BI view on navigation. The other modules remain placeholders.
- Sidebar.jsx and config/constants.js identify the BI dashboard as available.
- services/api.js reuses the existing authenticated client and sends a user bearer token
  only to relative GET /api/dashboard. No n8n secret, Supabase secret or DB password is
  present in this update. The existing Vite proxy routes /api/dashboard to FastAPI.
- utils/dashboard.js validates the response, derives totals and formats labels.
- BusinessDashboard.jsx and BusinessDashboard.css render KPIs, accessible labeled
  count bars, inventory alerts, quotation/follow-up status and ticket summaries.
  The page loads only on navigation, refreshes on request, and aborts obsolete requests.
  No production history, revenue estimates, fake trend data or automatic LLM calls.
- dev-tools/dashboard-contract.test.mjs contains mock test-only records, never
  imported into application code.

No new npm packages needed. No changes to .env files, authentication components,
package manifests, Vite config, shared theme CSS, existing chat hooks, or agent workflows.

## Tested
The contract tests passed (actual response shape, zero/empty data, malformed metrics).
The API client was exercised with mocked fetch and session dependencies: correct GET
and bearer header, missing token and aborted request do not call fetch, 401, 403, 502,
and malformed payload handled correctly. The full React build and live authenticated
dashboard require testing on the Windows installation. This remains a single-user
development/demo application, not a multi-tenant production system.
