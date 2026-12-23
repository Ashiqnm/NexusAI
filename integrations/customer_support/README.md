# NexusAI Customer Support V1

Extends the committed local RAG answers milestone with authenticated demo order tracking, manual ticket creation and listing, and the local extractive AI policy assistant. Existing database, roles and workflows stay intact. The workspace does not send messages, change orders, approve refunds, escalate or resolve tickets. The existing writer is insert-only; a future status-management release would require a separate reviewed permission boundary.

## Install
Stop FastAPI and Vite, keep Docker, n8n, and Ollama running. Extract the package and run install.py exactly once with your project's backend virtual-environment Python. The installer checks the previous Git commit, clean working tree and source hashes. It runs the Python and frontend tests and Vite build. Source changes are restored on failure; generated build output may remain. No commit is made automatically.

## One new workflow
Create a new n8n workflow and import **n8n/NexusAI-Customer-Support-Workflow.json**. It contains two independent protected routes in one workflow.
- **Orders webhook** (GET): existing NexusAI Backend Auth (X-NexusAI-Key).
- **Read demo orders**: existing PostgreSQL support reader credential for database role `nexus_support_reader`.
- **Tickets webhook** (POST): the same existing NexusAI Backend Auth.
- **List or create demo ticket**: existing PostgreSQL ticket writer credential for role `nexus_ticket_writer`.
Do not add nodes or change queries. Publish the workflow. If credentials aren't saved, configure only the missing role credential using the prior connection settings and that role's existing password, not postgres administrator. Do not share passwords in chat. No SQL migration or new roles required.

Restart FastAPI and Vite using the previous commands. Open Customer Support.

## Tests
1. Verify the six existing demo orders and one ticket (or actual database counts if they changed).
2. Search by order number, customer, SKU or product name; view order items, status, tracking and delivery fields. Missing values stay missing.
3. Select an existing demo order and create one ticket with category Delivery, priority Medium, description "Demo UI delivery inquiry". Confirm it appears once, with status Open. Creation derives the customer from the actual order and uses a frozen UUID v4 request. Retry the same pending request rather than making another when the result is unknown. Avoid refreshing the entire browser or signing out while a request is unconfirmed. A new request ID after a browser reload is a new ticket, not a retry.
4. Ask the policy assistant "What is the return policy?" Review the quoted source(s); it uses the existing `/knowledge/answer` API. Do not enter customer or private information into the policy prompt.
5. Verify Sales and Knowledge Base are still accessible before committing.

## Boundary
Authenticated single-user demo workspace. The support schema remains private and RLS limits order reads to demo records, ticket writes to demo orders. Existing support reader and ticket writer have distinct permissions. Writer can insert only permitted columns and read eligible records. No permanent database change during installation; SQL rollback test is for development, not an installation step. The bundled SQL was tested using both roles with rollback, including duplicate retry, changed retry conflict, unknown order rejection, and read/insert privileges. No new data persisted from tests.

The policy assistant retrieves sources from the shared knowledge library and runs Qwen3 locally. This is extractive, not a guarantee of complete or correct semantic interpretation. Source documents and query vectors remain in the existing Supabase/n8n architecture. No production multi-tenant customer access or automated communications.
