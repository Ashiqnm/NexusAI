# NexusAI – Lead creation update
Target: Windows repository `%USERPROFILE%\NexusAI`, commit `8304e90`.
This bundle adds lead creation to the existing Sales > Leads tab. No existing CRM customer creation, sales catalog, BI, quotation or follow-up workflow is replaced.

## What is already done in Supabase
The migration `nexus_crm_lead_create_boundary` was applied directly to NexusAI-Dev. There is a separate NOLOGIN role `nexus_crm_lead_writer`, limited to scoped customer IDs, active product IDs/SKUs, and creating/confirming scoped development leads. It cannot edit or delete leads or read customer contacts. A lead created here has status `new`, null score/notes, and does not reserve stock.
Repeated requests with the same UUID and matching details are confirmed rather than inserted again. A reused ID with different details is rejected. Concurrent/ambiguous outcomes require retrying the same ID after checking the list; a fresh ID is a fresh logical lead.
Rollback tests covered creation, identical retry, conflicting retry, inaccessible customer, blank optional budget, and forbidden update/contact access. No test rows or temporary test role access persisted. The included migration SQL is a record, **do not run it again** on this database.
Security advisor returned a project-level warning for leaked-password protection, unrelated to this migration. No change was made to authentication settings.

## Local install — one PowerShell session
1. Download and extract this archive.
2. Stop the FastAPI and Vite terminals with Ctrl+C (leave Docker and n8n running).
3. Run (in any PowerShell terminal):
```powershell
& "$env:USERPROFILE\NexusAI\backend\.venv\Scripts\python.exe" "$env:USERPROFILE\Downloads\NexusAI-Lead-Create-Update\install.py" --prepare-writer-login
```
If extracted elsewhere, adjust the installer path. The tool checks the clean Git checkpoint and exact frontend base files, adds the route to main.py, copies code, compiles Python, runs backend tests and the five frontend test suites, and builds the frontend. It restores source files if a test or build fails. It leaves Git uncommitted until the real app test passes.
When the separate Docker psql password prompt appears, enter the existing postgres database admin password, then choose and confirm a **new unique lead-writer password**. Do not send passwords to anyone or place them in project files. The CA certificate path defaults to the previously used Desktop certificate. The role login is enabled only after password setup. If this part fails after a successful source update, use `--writer-login-only` (and `--ca "path-to-certificate"` if needed); do not re-run the source installer.
No new Python/npm packages and no paid services are required.

## One-time n8n local setup
1. From the n8n workflow editor, create a new workflow and import `n8n/NexusAI-Lead-Create-Workflow.json` from the extracted ZIP. It includes the POST webhook, SQL, and parameter expression. No credentials are embedded; don't substitute an admin role.
2. Open Webhook. Choose the existing **NexusAI Backend Auth** Header Auth credential. Verify HTTP Method POST, Path `nexusai-leads-create`, response when last node finishes, first entry JSON.
3. Open Create or confirm lead. Create a new Postgres credential (not a change to the customer writer):
   - Name: NexusAI CRM Lead Writer
   - Host: `aws-1-ap-northeast-1.pooler.supabase.com`
   - Database: `postgres`
   - Port: `5432`
   - User: `nexus_crm_lead_writer.aunvzabsnpgpklbdgagl`
   - Password: the new writer password set in the local psql prompt.
   - SSL with verification enabled, same CA certificate contents/settings as the working NexusAI CRM Customer Writer credential. Do not enable ignore SSL issues.
4. Save and test the credential; publish the workflow. Do not press Execute step by itself, because the parameters require a POST webhook body.
5. Restart the FastAPI backend using your existing command (from backend, `.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000` if you normally use that). Restart frontend via `npm run dev` from frontend.
The backend reads the existing N8N_WEBHOOK_SECRET without exposing it and calls the fixed local webhook URL. No .env edits are needed.

## Live end-to-end check
- Visit localhost:8000/docs; confirm protected POST /sales/leads.
- Open NexusAI, sign in, Sales > Leads > Add lead.
- Choose an existing visible demo customer and active product, enter quantity 2 and optional budget 100.00 or leave blank, then create once.
- Expect success, count increasing from 8 to 9 if unchanged, status New, no artificial score, refresh from database. This intentionally inserts one demo lead.
- Verify Customers still works, and other modules are unchanged. If any submission is uncertain, use Retry same request; no automatic retry. Pending request is retained across in-app navigation but not reload/sign-out.
- Check Git status and commit only after verification. Do not commit environment files, database passwords, or credentials.

## Verification and limits
The live database rollback tests passed; all 26 frontend data-contract tests and mock frontend API checks passed; Python backend mock tests passed. The user's actual Windows React build and real n8n/HTTP/browser integration must still be checked; the installer runs the local tests/build. This is a scoped development CRM, not production multi-tenant authorization. No lead editing, scoring, stock reservation, quotations, email, or paid services are added.
