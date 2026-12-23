# NexusAI manual CRM follow-up management

An additive development-workspace update. Existing quote, lead, customer and agent follow-up workflows stay in place. DB migration was already applied to NexusAI-Dev; do not rerun it.

## Install on Windows
1. Keep Docker and n8n running; stop FastAPI and Vite with Ctrl+C in each of their terminals.
2. Extract the downloaded ZIP and run install.py once with the backend venv Python and `--prepare-writer-login`. The installer checks the previous saved quotation decision commit, source hashes, runs tests and Vite build, then prompts for the existing postgres password, followed by a NEW unique follow-up writer password twice. If source installation succeeds but credential configuration fails, use `--writer-login-only`, not a repeat installation.
3. Import `n8n/NexusAI-Followup-Management-Workflow.json` as a **new** workflow. Select existing **NexusAI Backend Auth** on the webhook. On the imported SQL node create/select **NexusAI CRM Follow-up Writer**, using the same host, port, database and SSL/CA settings as the working quote approver, username `nexus_crm_followup_writer.aunvzabsnpgpklbdgagl` and the new password. Do not disable certificate verification or edit the bundled query. Publish.
4. Restart FastAPI and Vite. Open Sales → Follow-ups. Select the CRM-approved Demo UI Company quotation, a future local date/time, and a contact method. Schedule. Confirm a pending row appears; then mark it completed after manually confirming. Optionally approve a fresh demo quotation and test cancellation. No email/SMS/call/reminder is sent by this workflow. "Completed" is a human-recorded status; the system does not verify contact occurred.
5. After successful live checks, stage `backend/main.py backend/followup_management.py backend/test_followup_management.py frontend/ integrations/followup_management/` and commit `Implement authenticated CRM follow-up management`. No .env files or passwords.

## Scope
- Only CRM-marked approved quotations can receive one manual follow-up each, consistent with the existing unique quotation constraint. Completed/cancelled tasks cannot be reopened, rescheduled or replaced in this release. Existing legacy records remain read-only in the CRM snapshot.
- Schedule must be in the future and within 365 days; date input uses browser timezone and persists UTC timestamp. Pending/overdue counts are based on the current CRM management results and the browser clock.
- The separate least-privilege role can insert marked pending tasks and update only status of its own pending tasks. Trigger records server resolution timestamp and database role. No individual human actor attribution in the current single-account development workspace.
- Idempotent replay: same quote, schedule and channel returns existing task; different schedule conflicts. Same terminal status returns original resolution; opposite status conflicts. Reload live records after uncertain network response.
- Existing agent writer is isolated from marked CRM records by its request-key policy. No messages, recipients, content generation, scheduled dispatch, AI tokens or new external dependencies are added. Do not enable any separate privileged automation to send these manual tasks.
