# NexusAI Knowledge Base V1 (development)

This update extends the committed CRM follow-up management milestone. It does not modify any existing n8n workflow or database schema. Existing knowledge documents and existing CRM records remain intact.

## Installation (Windows)

Stop FastAPI and Vite with Ctrl+C. Keep Docker, n8n and Ollama running. Extract this package and run install.py **once** using the existing backend virtual-environment Python. The installer checks the exact previous Git milestone and frontend source hashes, refuses a dirty working tree, installs the pinned PDF extraction library, tests the Python and frontend contracts and builds Vite. If a check, test or build fails after modifying source files, it restores source files; installed Python dependencies and generated build output may remain. It makes no Git commit.

Import **n8n/NexusAI-Knowledge-Base-Workflow.json** into a NEW n8n workflow. Do not re-import other workflows.
- Webhook: select the same existing Header Auth credential used by NexusAI backend workflows (X-NexusAI-Key).
- Index or retrieve knowledge: select the existing PostgreSQL knowledge **writer** credential (database role nexus_knowledge_writer, not an admin or reader). If it is not saved, configure it using the existing role password and previous verified Supabase connection settings. Never share a password in chat. No new password is required unless the existing password has been lost.
- SQL and query parameter are already supplied. Do not add a second SQL node. Publish this new workflow.
- Restart FastAPI and the frontend using the existing commands, and open Knowledge Base.

## Test
The existing demo return policy should be listed already. Upload examples/NexusAI-Knowledge-Test.txt as category Other, verify its passage count, search "When is employee orientation?" and check the original source passage. Re-upload the identical file: no duplicate should appear. Search for unrelated text and verify that results are only retrieved passages (semantic matches can still be irrelevant).

## Design and boundaries
- Private existing nexus_knowledge schema in Supabase. No table creation, migration or role change.
- Local Ollama all-minilm:22m (384-dimensional embeddings); no Gemini or paid API. Document extraction happens in FastAPI. The original file is not saved by the application.
- The private shared development library stores extracted text and vectors, not the original file. The existing knowledge reader can read uploaded documents too. Use only approved non-sensitive demo files. Local n8n workflow execution saving is disabled in the exported workflow.
- The authenticated single-user development scope is inherited from the current backend; not production-ready/multi-tenant.
- PDF text extraction only (no OCR), TXT and Markdown UTF-8. 1 MiB, 20 PDF pages, 20,000 extracted characters, 40 passages max. No document deletion or editing in the UI. Exact duplicate uploaded bytes are idempotent; renamed copies with same bytes reuse the original title/category.
- Source-linked retrieval, not generated answers. Exact cosine search, at most 5 passages, threshold 0.35 (not calibrated; score is not confidence). No LLM generation.
- Workflow uses one base64-encoded JSON parameter with a static SQL statement and atomic insertion of document + chunks. No interpolated SQL.
- SQL rollback test is a developer test, not an installation step; it temporarily sets the writer role inside a transaction and rolls back. It was exercised against the existing development database without persistent data or role changes.
