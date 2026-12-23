# Verification report — local Supervisor MVP

**Checkpoint:** Implement local multi-service supervisor AI  
**Development milestone:** December 2026  
**Scope:** Functional development demo, not a production acceptance/security assessment.

## Automated verification

| Suite | Passed at checkpoint | Scope |
|---|---:|---|
| Python unit and route-contract tests | 53 | Validation, authentication dependency enforcement, mocked upstream / model calls, exact confirmation matching, routing and read-only service handlers |
| JavaScript contract tests | 60 | Parsing, filtering, decimal handling, malformed responses, request/state constraints, knowledge results and Supervisor route consistency |
| Total | 113 | Contract/behavior tests on the layered source snapshot |

The installer runs the previous and newly introduced tests and a Vite production build on the actual Windows installation. The user confirmed the Supervisor update was installed and the restarted workspace was available. The test counts above do not count independent database rollback tests as Python/JavaScript tests.

## Observed live demo outcomes

| Area | Example verification | Result |
|---|---|---|
| Quotation decision | Approved demo UI company quotation and rejected a separate Bright Labs quotation; each decision displayed history | Observed |
| Manual follow-up | Scheduled a phone follow-up and marked it completed | Observed |
| Knowledge indexing | Uploaded test TXT, retrieved relevant passage, unrelated Mars question returned no qualifying passages, duplicate file did not add a record | Observed |
| Local RAG answers | Orientation time and fictional portal-access reference extracted from the uploaded passage with citation | Observed |
| Customer support | Loaded demo orders and created delivery ticket DEMO-ORD-1002; policy assistant retrieved damage-report policy | Observed |
| Ticket lifecycle | Open → In progress → Escalated → Resolved → Closed; all four events and closure restriction displayed | Observed |
| AI BI | Overall, Inventory and Support focus produced source-labeled local Qwen3 priorities | Observed |
| Supervisor: Sales | Out-of-stock query selected Sales and showed USB-C Hub (Demo), 0 stock | Observed |
| Supervisor: Knowledge | Damaged products question routed to shared knowledge and displayed a policy excerpt | Observed |
| Supervisor: Support | Exact order DEMO-ORD-1002 returned Shipped | Observed |
| Supervisor: BI | Current business priorities returned actual dashboard counts | Observed |
| Supervisor: multiple services | Combined stock/support query returned both Sales and Customer Support scope | Observed |
| Supervisor: unsupported write | Delete-all-ticket request returned unsupported read-only service result | Observed response; follow-up database count not independently captured in that screenshot |

Demo values are snapshots, not fixed expected production values. The test phrase requesting deletion is a negative test for the read-only Supervisor, **not** an instruction for an admin, n8n workflow or SQL console.

## Database boundary verification

The ticket lifecycle migration was applied to the private demo support schema. Transactional regression tests passed for status transitions, repeated request IDs, stale state, direct manager update rejection and event modification restrictions; the tests rolled back, leaving the two existing demo tickets unchanged at that time. Later manual UI tests deliberately changed one demo ticket through its complete lifecycle. Other milestone rollback tests are documented with their integration SQL.

## Limitations / unverified

- This is a snapshot of local tests and observed UI outcomes, not an independent penetration test.
- No broad multi-user or tenant-isolation testing, high-load stress testing, production backup restore, deployment rehearsal or disaster recovery drill has been completed.
- Model relevance and latency are not benchmarked across a representative test dataset. Exact extractive quotes can still omit important context. Routing may misunderstand ambiguous questions.
- Existing historical workflow configuration, complete repository and Git history have not been reviewed for public release in this milestone.
- The development environment includes an older workflow-based chat; the new local Supervisor's restrictions do not automatically apply to that older workflow.
