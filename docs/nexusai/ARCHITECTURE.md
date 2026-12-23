# NexusAI architecture and engineering decisions

## System boundaries

| Layer | Responsibility |
|---|---|
| React / Vite | Workspace navigation, trusted UI inputs, confirmation steps, contract validation, visible source labels |
| Supabase Auth | Development sign-in and access tokens |
| FastAPI | Revalidates authenticated API access; validates payloads; delegates to fixed n8n webhooks or local model endpoints |
| n8n | Workflow orchestration and parameterized database operations with stored credentials |
| PostgreSQL / pgvector | Development CRM, products, demo support data, audit events and document vectors |
| Ollama | Local 384-dimension embeddings and Qwen3 inference for extraction, prioritization and routing |

The existing AI Chat path goes through its original n8n orchestration and separately configured model. The newer Supervisor, Knowledge answers and Business Insights use local Qwen3; this does not prove all historical workflow calls are local or free.

## Request path and trust boundary

```mermaid
sequenceDiagram
  actor User
  participant UI as React workspace
  participant Auth as Supabase Auth
  participant API as FastAPI
  participant Model as Ollama Qwen3
  participant N as n8n webhook
  participant DB as PostgreSQL
  User->>UI: Ask business question
  UI->>Auth: Obtain current access token
  UI->>API: POST /supervisor/query + bearer token
  API->>Auth: Revalidate access
  API->>Model: Question and bounded route schema
  Model-->>API: One to three service IDs
  API->>API: Validate allowlist and dispatch fixed read handlers
  API->>N: Authenticated fixed webhook requests
  N->>DB: Parameterized read operations
  DB-->>N: Records or aggregate counts
  N-->>API: Structured results
  API->>API: Validate and render exact source facts
  API-->>UI: Route, source and structured result
```

In-process service calls reuse existing FastAPI endpoints and their authentication. The actual underlying API and workflow differ by route. Knowledge questions trigger the additional embedding/retrieval/extractive-answer path described below.

## The Supervisor

**Model-controlled:** route choice from a predefined schema, at most three distinct service IDs.

**Code-controlled:** validation of response shape, fixed paths/methods, actual API invocation, aggregation, record matching, citations and rendering. No unrestricted tool API, SQL generation, autonomous write action or free-form model-generated factual response is exposed by this workspace.

| Example route | Existing source |
|---|---|
| stock, out_of_stock, low_stock, prices | GET /sales/catalog |
| sales_summary, support_summary, business_summary | GET /dashboard |
| order_status | GET /support/orders |
| knowledge | POST /knowledge/answer (read-only question) |

Only exact demo order numbers are matched for order lookup. Catalog listing is bounded to 20 rows per service. Read handlers can share a single dashboard read within a request. A business_summary uses fixed operational priority rules; AI ranking of insights is a separate Business Intelligence workspace feature.

The model can misunderstand an ambiguous request. Invalid output fails closed. The UI displays selected routes and source information; users can check against the module. Questions are independent, not a persistent multi-turn conversation in this workspace.

## Knowledge retrieval (RAG)

```mermaid
flowchart TD
  F["Approved demo PDF / TXT / Markdown"] --> X["Extract readable text"]
  X --> C["Chunk text; identify duplicate file by hash"]
  C --> E["Local all-MiniLM embeddings"]
  E -->|384-dimensional vectors| D["Supabase pgvector library"]
  Q["Question"] --> QE["Local query embedding"]
  QE --> S["Similarity retrieval"]
  D --> S
  S --> P["Up to five relevant passages"]
  P --> M["Local Qwen3 extractive answer"]
  M --> V{"Quote exactly present in source?"}
  V -->|Yes| A["Display excerpt and citation"]
  V -->|No / insufficient evidence| R["Withhold answer"]
```

Current bounds in the knowledge UI: 1 MB input, 20 PDF pages, 20,000 extracted characters, 40 passages. PDF requires readable text (not OCR). Exact duplicate uploads are not added. The RAG answer model selects literal source text, not unconstrained synthesized answers. A similarity score is not a calibrated probability of correctness. Document deletion is not exposed in the current workspace.

## Sales operations

The CRM UI records validated customers and leads. Draft quotations use server/database validation and exact price calculations, not a free-form LLM calculation; the Sales area also provides human approval/rejection and manual follow-up management. Status changes are separate from creation. Confirmations and request IDs support safe handling of uncertain/repeated requests. No actual email is sent by these CRM workspace actions.

## Support lifecycle

```mermaid
stateDiagram-v2
  [*] --> Open
  Open --> InProgress
  Open --> Escalated
  InProgress --> Escalated
  InProgress --> Resolved
  Escalated --> InProgress
  Escalated --> Resolved
  Resolved --> InProgress
  Resolved --> Closed
  Closed --> [*]
```

A status-manager operation appends a reason-bearing event, and its transaction applies the expected status change. The database role is separate from the ticket creator. Retry identifiers prevent identical repeats from creating duplicate history. Stale state/conflicting requests are rejected. The event records the manager role, not individual authenticated account identity. Direct manager status updates are guarded by trigger logic. This is demo-only; the role design is not a complete multi-tenant permission system.

## Business Intelligence

The dashboard reads aggregate operational metrics such as lead/quotation counts, ticket status, stock alerts and overdue orders. Its AI panel sends only allowlisted aggregate counts and labels to Qwen3. The model ranks up to four candidate IDs; code produces the numbers and recommended actions. Invalid or unavailable model responses fall back to a clearly labeled deterministic ordering. Recommendations require review. No recognized revenue estimates or forecasts are included.

## Trade-offs and next engineering work

- Local models control API costs and keep inference on the workstation, but latency and routing quality depend on hardware and model behavior.
- Separate scopes and strict response validation reduce overreach; they do not guarantee correctness.
- Locally exposed development services, shared workspace access, historic workflows, secret history and hosted database configuration need review before any external deployment.
- More work: complete reproducible setup, independent permission tests, per-identity authorization/audit, operational monitoring, backup/restore testing, load testing and carefully scoped deployment.
