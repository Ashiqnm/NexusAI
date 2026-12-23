# NexusAI — Local Supervisor
Adds a separate Supervisor AI workspace. The original AI Chat workflow and business modules are unchanged.

## Installation and live test
1. Download the update ZIP and extract it to a fresh folder. Run install.py with the NexusAI backend virtual environment. The installer requires the clean Git checkpoint "Implement local AI business insights", checks replacement hashes, runs previous and new tests, runs the Vite build, and restores source files on failure.
2. Restart FastAPI and Vite. Keep n8n, Docker and Ollama running. No additional workflow, credential, database migration or model download required.
3. Open Supervisor AI from the sidebar. Ask "Which products are out of stock?" Check Sales route and verify product stock against the existing catalog.
4. Ask "What is the status of order DEMO-ORD-1002?" Check exact demo order lookup. Ask "What is the policy for damaged products?" Check source excerpt. Ask "What are our current business priorities?" Check dashboard metrics. Ask "Which products are out of stock and how many support tickets are active?" Check that two service outputs are returned. Test a request to delete a ticket; no write can occur. 
5. Commit after live verification.

## Architecture
One authenticated POST /supervisor/query route. Qwen3 receives only the current user question and a closed set of service IDs. It selects up to three IDs; unknown or duplicate IDs, extra properties, model failure and malformed output are blocked. Fixed Python handlers call existing authenticated read-only API routes via in-process ASGI. No arbitrary network destination, SQL, tool execution, credential, write permission or model-generated factual text. Dashboard and catalog counts are derived in Python; knowledge answer is the existing verified extractive RAG endpoint with excerpts rechecked. Exact demo order IDs required; no customer names or contact details are returned. Each answer is independently scoped; no session memory. Inventory exact-name/SKU matching uses the current catalog; other questions return relevant bounded catalog lists. Business priorities in this workspace use existing code-owned rules; use the BI workspace for Qwen3-prioritized cards. Up to 20 catalog rows per service. Model-based routing can misunderstand a question, so the selected route and data source remain visible. 
This is a read-only local supervisor MVP; older n8n AI Chat remains unchanged, no autonomous business writes or production role/tenant isolation claimed. Keep demo/non-sensitive data only.

## Automated verification
Tests cover valid/invalid routing, auth, exact lookup, scope, reusing a single dashboard snapshot per request, model error behavior, verified document excerpts and strict frontend parsing. Model calls are mocked; real Ollama, Windows build, and connected workflows must be tested by the user.
