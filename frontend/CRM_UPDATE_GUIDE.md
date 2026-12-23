# NexusAI – read-only CRM workspace update

## Prerequisites
- Latest working frontend with the Sales Product Catalog and Business Intelligence dashboard (commit 4c0ec17).
- Published CRM API V1 n8n workflow with header authentication and the scoped CRM reader.
- Protected FastAPI GET /sales/crm returns {"status":"success","crm":{...}} for the verified user.
- No new npm packages, credentials, database migrations, or AI model calls.

## Install (Windows PowerShell)
1. Leave the FastAPI, n8n, and Docker processes running.
2. Stop only the Vite frontend terminal using Ctrl+C. Use a separate PowerShell prompt if needed.
3. Download the update ZIP and extract its contents directly into the existing frontend directory:

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\NexusAI-CRM-Workspace-Update.zip" -DestinationPath "$env:USERPROFILE\NexusAI\frontend" -Force
cd "$env:USERPROFILE\NexusAI\frontend"
node --test dev-tools/dashboard-contract.test.mjs dev-tools/sales-contract.test.mjs dev-tools/crm-contract.test.mjs
npm run build
npm run dev
```

If the ZIP is saved elsewhere, adjust the literal path. Stop if extraction, tests, or build fail. A main bundle size warning alone is not a build failure.

## Verify in the browser
Open http://localhost:5173, sign in to NexusAI if prompted, click Sales. Products stays the default section.
- Products: existing six demo products; search/filter/sort still work.
- Customers: five records; related lead, quotation, and follow-up counts.
- Leads: eight records; search/filter by status. Missing lead scores display Not scored; missing budgets show a dash.
- Quotations: six records, including draft/approved/rejected. Dates, totals, GST, discount. Status is read-only; quote totals are not revenue.
- Follow-ups: six records with channel, scheduled/completed dates and status; a missing completed timestamp or quotation is a dash.
- Refresh returns a new timestamp. A network failure must show an error instead of fabricated records.
- Business Intelligence and AI Chat remain available.
Counts above reflect the current development snapshot and may change when source data changes.

## Implementation
The SalesWorkspace navigation preserves the existing Products component and lazily renders CRMPanel. CRMPanel obtains one authorized snapshot for all four read-only CRM sections. No CRM data is intentionally persisted in frontend browser storage by this feature. Switching among the CRM sections reuses the mounted snapshot; returning from Products fetches again. Refresh resets filters and requests a fresh snapshot. Date formatting uses the browser locale/timezone. Decimal strings remain exact, and missing data is never replaced with zero. Currency is not provided by this API. The only CRM network request from the frontend is GET /api/sales/crm with the current Supabase user access token; no n8n secret or database password goes to the browser. FastAPI and the scoped CRM database role remain the authorization boundaries.

Files replaced: src/App.jsx, src/services/api.js.
Files added: src/components/SalesWorkspace.jsx, src/components/CRMPanel.jsx, src/components/CRMWorkspace.css, src/utils/crm.js, dev-tools/crm-contract.test.mjs, CRM_UPDATE_GUIDE.md.
Contract tests: 3 BI + 5 catalog + 6 CRM. Run the full React build on the Windows machine after extraction.
No changes to environment files, existing product and dashboard component files, chat logic, auth implementation, or backend files.
