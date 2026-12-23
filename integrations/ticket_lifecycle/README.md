# NexusAI manual ticket lifecycle
Additive update after the authenticated customer support workspace. The private demo database migration is already applied to the existing NexusAI Supabase project; do not run it again. Existing workflows are unchanged.

1. Extract the ZIP into Downloads/NexusAI-Ticket-Lifecycle-Update.
2. From PowerShell run the package install.py with the project's backend virtual environment. The installer checks Git history, file hashes and clean status, tests all previous contracts plus new ones, builds Vite and restores source files if any step fails.
3. Run prepare_login.py with the same Python. Requires Docker and the existing Supabase CA certificate. Enter admin password first, then a new unique manager password twice, silently. Never share passwords.
4. In n8n create a separate Postgres credential named NexusAI Ticket Lifecycle Manager, use the existing writer credential connection host/port/database/SSL verification settings, and user nexus_support_ticket_manager.aunvzabsnpgpklbdgagl (Supabase session pooler), new manager password. Do not modify existing credentials.
5. Import n8n/NexusAI-Ticket-Lifecycle-Workflow.json as a NEW workflow, select NexusAI Backend Auth in the webhook node and NexusAI Ticket Lifecycle Manager in the Postgres node; publish. Existing support workflow stays published.
6. Restart FastAPI and Vite; open Customer Support. Test open → in progress → resolved → closed (closure is terminal), and check history. Escalation is manual; resolved may be reopened to in progress. Use demo tickets only. No email or refund or order changes.
7. After checking all outcomes, commit the update.

Access: existing signed-in development workspace, separate limited manager DB role; history records role, not individual account identity. No production tenant/role authorization is claimed. Do not expose webhooks or real customer data.

Database artifacts: boundary, fixed parameterized query, rollback-only SQL regression test. The latter requires an open demo ticket with no lifecycle events. Do not run outside its transaction.
