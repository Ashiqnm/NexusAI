[![NexusAI · Business operations assistant](docs/media/nexus-banner.jpg)](https://ashiqnm.github.io/ashiqportfolio/#watch-nexusai)

[**Watch the 1:34 walkthrough**](https://ashiqnm.github.io/ashiqportfolio/#watch-nexusai) &nbsp; · &nbsp; [Architecture](docs/nexusai/ARCHITECTURE.md) &nbsp; · &nbsp; [Tests](docs/nexusai/TEST_REPORT.md) &nbsp; · &nbsp; [Ashiq’s portfolio](https://ashiqnm.github.io/ashiqportfolio/)

# NexusAI

**Which products are out of stock, and how many support tickets are active?** Ask both questions at once. A local Qwen3 model routes the request to the sales catalog and support dashboard. Each result names its source.

NexusAI brings sales, document search, customer support and operational analytics into one signed-in workspace. The supervisor can read records. A person must approve a quotation or confirm a ticket change in the relevant module.

**Status:** Five-module MVP implemented and exercised using fictional development data. Not production-ready; public deployment, tenant isolation and security review remain future work.

## What the system does

| Module | Implemented capabilities |
|---|---|
| Sales | Product catalog, stock and exact decimal pricing; customer and lead creation; controlled quotation drafts, human approval/rejection and manual follow-ups |
| Knowledge Base | Index readable PDF, TXT and Markdown documents; local embeddings; semantic passage retrieval and extractive answers with citations |
| Customer Support | Demo order lookup; create support tickets; audited manual escalation, resolution and closure; policy assistant |
| Business Intelligence | Current operational counts, inventory alerts and local AI prioritization of code-verified findings |
| Supervisor AI | Local Qwen3 routes questions to one or more allowlisted read-only services and reports their verified results |

The original workflow-based AI Chat is also preserved. Its configured model and credentials are separate from the newer local Supervisor.

## Architecture

```mermaid
flowchart LR
  U["Signed-in user"] --> UI["React + Vite"]
  UI <-->|Session and access token| AUTH["Supabase Auth"]
  UI -->|Authenticated API| API["FastAPI"]
  API -->|Local protected webhooks| N8N["Self-hosted n8n"]
  N8N -->|Restricted database credentials| DB["PostgreSQL + pgvector"]
  API -->|Router, extractive RAG, prioritization| O["Ollama"]
  API -->|Local embedding requests| O
  API --> SUP["Read-only Supervisor"]
  SUP -->|Allowlisted service dispatch| API
```

See [Architecture](docs/nexusai/ARCHITECTURE.md) for data flow and authorization boundaries.

## Design principles

- Models route and select evidence; ordinary Python and SQL validate records and calculate figures.
- Credentials stay out of client-side code. The frontend uses a public Supabase configuration and a signed-in session.
- Quotation decisions, follow-up actions and support ticket lifecycle changes require deliberate human action in the workspace.
- Separate limited database roles support narrowly bounded reads and writes.
- Ticket status changes are recorded with their reasons and database timestamps. Closure is terminal in the current UI.
- Unsupported or unverified Supervisor routes do not turn into arbitrary SQL or write calls.
- No automated customer email, refund, stock purchase or order mutation is claimed.
- Quotations are not recognized revenue, and one snapshot does not support forecasting.

## Stack

React · Vite · JavaScript · Python · FastAPI · n8n · Docker · Supabase Auth · PostgreSQL · pgvector · Ollama · Qwen3 4B Instruct · all-MiniLM embeddings (384-dimensional).

## Demo

Try these questions in the Supervisor workspace:

1. Which products are out of stock?
2. What is the policy for damaged products?
3. What is the status of order DEMO-ORD-1002?
4. What are our current business priorities?
5. Which products are out of stock, and how many active support tickets do we have?

The combined question demonstrates routing to Sales and Customer Support in one request. The development demo also includes a rejected request to delete support tickets.

## Verification

At the Supervisor checkpoint, the layered source snapshot passed 53 Python tests and 60 JavaScript contract tests (113 total). The signed-in Windows demo also exercised all four individual services, combined routing and the unsupported-delete response. Tests use mock services where appropriate; they do not constitute an independent production security audit.

See [Test report](docs/nexusai/TEST_REPORT.md), [Local runbook](docs/nexusai/LOCAL_RUNBOOK.md) and [Release checklist](docs/nexusai/RELEASE_CHECKLIST.md).

## Local setup

This documentation describes the existing working NexusAI development installation. It is not a complete automated fresh-install bundle: legacy database foundation migrations, imported workflows, credential configuration and locally installed models must be available. The runbook identifies the requirements without revealing secrets.

## Author

Ashiq NM — B.Tech Computer Science and Engineering (AI & ML).


## Licence

© 2026 Ashiq NM. All rights reserved. No permission to use, copy, run, modify or distribute this code without written permission. See [LICENSE](LICENSE).
