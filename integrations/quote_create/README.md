# NexusAI — Draft quotation creation
Prerequisite: clean Windows repo after commit "Implement authenticated CRM lead creation".
This adds a Create quotation form in Sales > Quotations, based on an existing eligible sales lead. The selected lead fixes the quantity. Current active catalog price is independently rechecked by the database. Discount and GST percentages are explicitly provided by the user (no tax rate assumed). Money uses exact cents/decimal arithmetic with half-up rounding, matching the existing quotations constraints. Preview is not a saved record. The created quotation is DRAFT — Pending Human Approval. No approval, email, stock reservation, or lead status change occurs.

## Database
Migration `nexus_crm_quote_create_boundary` already applied to NexusAI-Dev. Separate NOLOGIN role `nexus_crm_quote_writer` can read only the columns required for scoped lead/product selection and perform scoped draft insert/confirmation. It cannot approve, edit, delete, or read customer contacts. Existing Agent quotation/approval roles and policies are unchanged. CRM-created drafts are explicitly marked and use their primary key as the request identifier (request_key is null), so the pre-existing Agent approval/follow-up path does not act on them. A separate authenticated approval feature is future work.
Rollback tests confirmed creation, exact calculation, identical retry, conflicting retry, stale price, unknown lead, and forbidden update/contact read; no test quotation was persisted. The SQL files are included for project history, do not execute the migration again.
The security advisor has an existing project-level warning about leaked-password protection. It was not changed as part of this scoped update: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

## Install locally
Stop FastAPI and Vite with Ctrl+C, leave Docker and n8n running. Extract this ZIP, then:
```powershell
& "$env:USERPROFILE\NexusAI\backend\.venv\Scripts\python.exe" "$env:USERPROFILE\Downloads\NexusAI-Quote-Create-Update\install.py" --prepare-writer-login
```
The installer checks the saved lead-creation Git milestone and matching frontend sources, patches the backend registration, copies exact source files and integration assets, compiles and runs mock backend tests (lead and quote), runs 32 frontend contract tests, builds the React app and restores source files if tests/build fail. It does not commit. It requires the existing backend virtualenv, Node/npm and Docker, not any new dependency.
The final secure psql prompt asks for your existing postgres admin password, then a new unique quotation-writer password twice. Enter them privately, not into chat, source code, or a .env file. SSL verification uses the previous downloaded CA certificate. If password setup fails after installation succeeds, use the same command with `--writer-login-only`; optionally pass `--ca "path-to-certificate"`.
If the Git milestone differs, the installer stops before writing anything; send the non-secret error output for guidance.

## n8n — one new two-node workflow
Import the installed JSON file:
```text
C:\Users\ashiq\NexusAI\integrations\quote_create\n8n\NexusAI-Quote-Create-Workflow.json
```
The workflow is named NEXUS AI - QUOTATION CREATE API V1. It has exactly two nodes: Webhook → Create or confirm draft. The query and parameters are preconfigured. Do not add a third node or modify existing workflows.

Webhook: select the existing NexusAI Backend Auth header credential. Confirm POST, path nexusai-quotations-create, respond when last node finishes, First Entry JSON.
In the existing second node, create a NEW credential:
- Name: NexusAI CRM Quote Writer
- Host: aws-1-ap-northeast-1.pooler.supabase.com
- Database: postgres
- Port: 5432
- User: nexus_crm_quote_writer.aunvzabsnpgpklbdgagl
- Password: new quotation-writer password chosen in psql.
- SSL: Require, Ignore SSL Issues OFF, use the same verified CA content as the CRM Lead Writer credential.
Save/test credential, select it in the second node and publish the workflow.
The FastAPI route uses the existing backend-only N8N_WEBHOOK_SECRET and fixed local webhook URL. No .env edits.

## Restart and test
Use the existing FastAPI startup command and npm run dev in frontend. Swagger should show authenticated POST /sales/quotations. Sign in at localhost:5173, go to Sales > Quotations > Create quotation. Choose the newly created Demo UI Company / Dell Inspiron 15 lead, quantity 2, unit price 55000.00, discount 10, GST 18 (demo inputs only, not a recommendation).
Expected preview: base 110000.00; discount 11000.00; subtotal 99000.00; GST 17820.00; total 116820.00. Click Create draft once. Total quotations should increase 6→7 if no other records changed. Verify status Draft and correct total. This creates one development record. No currency is asserted, no emails sent, no actual tax advice.
If the outcome is uncertain, use the same request retry; changing the lead or price requires checking records and explicitly discarding the old request before creating a new one. Request IDs remain in the authenticated app until reload or sign-out. Different UUIDs are new logical drafts, not deduplicated by content. A stale catalog price or lead quantity is rejected server-side.
Check Customers and Leads still display existing data. Commit after successful live test. Include backend/main.py, backend/quote_create.py, backend/test_quote_create.py, frontend/ and integrations/quote_create/; don't commit secrets.

## Verification and limitations
Live PostgreSQL rollback checks passed. The frontend 32 contract tests and mocked API request/response tests passed; Python backend tests passed. The actual Windows React build, imported n8n workflow and signed-in end-to-end test still require execution on the user's machine. This is development data, not production multi-tenant authorization.
