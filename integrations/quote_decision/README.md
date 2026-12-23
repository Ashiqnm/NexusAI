# NexusAI quotation decision update

This additive release introduces human approval/rejection in Sales → Quotations. The separate prior workflows and existing agent quotation approval remain unchanged. The database migration has already been applied to NexusAI-Dev; do not run it again. The new Postgres role is initially NOLOGIN; credentials are set locally.

## Install once on Windows

1. Save the quote-creation Git milestone (commit message: `Implement authenticated CRM quotation creation`). Stop FastAPI and Vite with Ctrl+C in their own terminals; keep Docker and n8n running.
2. Download/extract this ZIP and invoke the installer with `--prepare-writer-login` from **one** PowerShell window. This checks the previous source files, adds the new files, runs the existing and new tests and builds Vite. It then prompts for the existing Supabase postgres password and a new unique quotation-approver password twice. Passwords are entered locally, not stored in Git. If the source install succeeds but password configuration fails, resume only with `--writer-login-only`.
3. Import `n8n/NexusAI-Quote-Decision-Workflow.json` as a NEW workflow. Do not import over any existing workflow. It contains exactly two nodes, a POST Webhook and the prefilled SQL node.
4. Webhook credential: select existing **NexusAI Backend Auth**. SQL node: create a new Postgres credential **NexusAI CRM Quote Approver** with the same host, database, port, SSL settings and CA certificate as your working quote writer. Use username `nexus_crm_quote_approver.aunvzabsnpgpklbdgagl` and the new approver password. Never disable certificate validation. Select credential on the imported SQL node; leave its query and parameters untouched. Save and publish the new workflow.
5. Restart FastAPI and frontend with the same commands as before. Open Sales → Quotations. Under Human approval select a CRM-created draft, choose a decision, enter a reason and confirm. Check the recorded status, history and timestamp. If a request is not confirmed, reload history before retrying. Create a second demo draft to test rejection.
6. After verifying the live UI, review `git status --short` and add only `backend/main.py backend/quote_decision.py backend/test_quote_decision.py frontend/ integrations/quote_decision/`. Commit `Implement authenticated CRM quotation decisions`. Do not commit credentials or .env.

## Boundary and behavior

- Separate NO-BYPASSRLS Postgres role; grants limited to row-scoped reading and updating status/reason. Existing quotation totals, old agent records and contact data are unavailable for edits. DB trigger sets role and timestamp. RLS permits only marked CRM-created drafts, transitioned once to approved or rejected.
- Repeating identical decision returns the existing decision and original timestamp. A different reason or opposite decision is rejected. Concurrent requests cannot overwrite a recorded decision. After ambiguous responses, consult actual database history.
- Audit timestamp and database role are recorded; the role does not identify an individual human. This is a single-account development workspace, not multi-tenant production authorization.
- Authentication is checked at FastAPI, and the existing header secret protects the local n8n endpoint. No Gemini calls, emails, tax recalculations, stock reservation or lead status changes.
- SQL source and rollback checks are included as documentation. The rollback test requires an existing marked draft and a legacy draft; do not execute it against production data.
