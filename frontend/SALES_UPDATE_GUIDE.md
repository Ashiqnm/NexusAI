# NexusAI — Sales Product Catalog V1

This focused update extends the authenticated Obsidian Gold frontend at commit
53ee30d. It needs the published n8n Sales API and authenticated FastAPI
GET /sales/catalog route already added. The response contract is
{status:"success",catalog:{as_of,scope,products:[{sku,name,category,unit_price,stock_quantity}]}}.

## Install
1. Keep FastAPI, Docker and n8n running. Stop only the Vite server (Ctrl+C).
2. Save NexusAI-Sales-Catalog-Update.zip to Downloads.
3. In a free PowerShell tab:
   `Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\NexusAI-Sales-Catalog-Update.zip" -DestinationPath "$env:USERPROFILE\NexusAI\frontend" -Force`
4. `cd "$env:USERPROFILE\NexusAI\frontend"`
5. `node --test dev-tools/dashboard-contract.test.mjs dev-tools/sales-contract.test.mjs`
6. `npm run build`
7. `npm run dev`
8. Open http://localhost:5173 and sign in. Click Sales. Verify the product
   catalog, search by USB, category filter Laptop, stock filter Out of stock,
   price sort and refresh. Confirm Business Intelligence still opens.

## Design and integration
- App.jsx adds a separate lazy-loaded Sales route while preserving the BI route,
  workspace authentication and chat. Sidebar and module constants enable Sales.
- services/api.js extends the existing API client: GET /api/sales/catalog through
  the Vite proxy with the current Supabase access token; no database or n8n secrets
  in browser code. FastAPI verifies authentication for every request.
- utils/sales.js validates the catalog before display. Quantities and prices
  cannot be silently substituted. Price sorting compares exact decimal strings.
- SalesDashboard.jsx and SalesDashboard.css provide the current snapshot, product
  and stock totals, search, filters, sorting, responsive table, refresh and error
  feedback. The same development threshold of 10 units is used for low stock.
  Filters are local to the view and retained on refresh.
- Unit prices have no explicit currency in the response and are intentionally
  displayed without a currency symbol. The active product catalog is read-only;
  customer/lead records, quotations and follow-ups are separate future modules.
- The test fixture is used only by dev-tools/sales-contract.test.mjs.

No dependencies, environment files, authentication login/logout components,
BI-specific files, chat hooks, shared design tokens or database permissions
are changed. No extra model calls are made.

## Verified
Five Node contract tests passed (real response shape, counts, case-insensitive
search, category & stock filters, price and stock sort, empty results,
malformed data). Mocked API tests verified authenticated GET, no-store,
401/403/502, invalid response, rejection before network for missing token and an
aborted request. The full Vite build and live authenticated page require a test
on Windows. This is a local single-user development MVP.
