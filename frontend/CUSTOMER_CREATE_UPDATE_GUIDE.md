# NexusAI – Customer creation frontend update

Prerequisites: commit 04a7055 plus the new backend POST /sales/customers route, N8N_CUSTOMER_CREATE_URL in backend/.env, and published Customer Create API V1 workflow with separate writer credential. The webhook creation and idempotency were tested against Supabase; the signed-in FastAPI POST must now be verified in the app.

## Install on Windows
Stop only Vite (Ctrl+C); leave n8n and FastAPI running.
Extract the ZIP contents directly into the existing frontend folder:

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\NexusAI-Customer-Create-Update.zip" -DestinationPath "$env:USERPROFILE\NexusAI\frontend" -Force
cd "$env:USERPROFILE\NexusAI\frontend"
node --test dev-tools/dashboard-contract.test.mjs dev-tools/sales-contract.test.mjs dev-tools/crm-contract.test.mjs dev-tools/customer-create-contract.test.mjs
npm run build
npm run dev
```

Adjust the ZIP path if downloaded elsewhere. Stop if a test or build fails. A bundle-size warning alone is not a failed build.

## Verify
1. Sign in at http://localhost:5173, then Sales > Customers.
2. Confirm six customers including the existing webhook test customer. Select Add customer.
3. Try submitting a blank customer name: no record should be created.
4. Enter the synthetic name "Frontend Demo Customer" and company "Demo UI Company", then Create customer. This deliberately creates one additional demo record (seven customers if nothing else changed).
5. Confirm the success notice, refreshed list, and zero related activity on the new record.
6. Check Products, Leads, Quotations, Follow-ups and Business Intelligence still load. These remain read-only.

## Behavior and boundaries
- Name required, company optional. Contact fields are not collected.
- All writes use the signed-in user's bearer token to FastAPI; no browser n8n secret.
- Each logical submission gets a UUID. An uncertain failure locks the submitted details and Retry uses the exact same ID and payload. No automatic retries.
- The authenticated workspace holds pending actions across module navigation; signing out or reloading clears pending details. Never start a fresh request after an uncertain result without checking the customer list first.
- The explicit Discard request action warns about uncertain outcomes and refreshes records. It does not delete or cancel an insert already running on the server.
- A validated 201 created or 200 already_created response triggers a new snapshot; no optimistic/fake records.
- Same ID retry prevents duplicate records, but separate IDs with identical names are not deduplicated.
- Existing products, leads, quotations and follow-ups remain read-only. The dashboard may have a separate demo scope and is not modified here.
- No new packages, API keys, backend changes or model calls.

## Files
Replaced: src/App.jsx, src/components/SalesWorkspace.jsx, src/components/CRMPanel.jsx, src/components/CRMWorkspace.css, src/services/api.js.
Added: src/components/CustomerCreateForm.jsx, src/hooks/useCustomerCreate.js, src/utils/customerCreate.js, dev-tools/customer-create-contract.test.mjs, this guide.

All 20 data contract tests passed in scratch (14 existing and 6 new). A mocked API check also confirmed bearer-authenticated POST and response handling. The real React build and authenticated browser POST must be verified on Windows.
