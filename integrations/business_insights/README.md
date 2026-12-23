# NexusAI — AI Business Insights
Read-only extension of the existing Business Intelligence dashboard. No new workflow, database migration, credential or model required.

## Install and test
1. Extract the ZIP to Downloads/NexusAI-Business-Insights-Update.
2. Run install.py using the existing backend virtual environment. It requires a clean Git tree at the "Implement audited support ticket lifecycle" milestone, validates expected file hashes, runs all contract tests and Vite build, and restores source changes if testing fails.
3. Restart FastAPI and Vite. Keep n8n, Docker and Ollama running and the existing authenticated dashboard workflow published.
4. Open Business Intelligence. Select Overall priorities and Generate insights. Verify the snapshot timestamp, selected metrics and the source label (local Qwen3 or rule-based fallback). Select Inventory and check the returned counts against the existing dashboard. Select Customer support and check the active/closed ticket totals. If all tests pass, commit.

## Architecture
The authenticated POST /business/insights endpoint reuses GET /dashboard in process, including its user authentication; its upstream dashboard workflow remains unchanged. It derives allowlisted integer counts from the current server-side snapshot. Only IDs, category labels, counts and ranking hints go to the installed local Qwen3 model. The model ranks up to four candidate IDs within the selected focus. Invalid IDs, malformed output, model downtime or busy model trigger a clearly labeled deterministic fallback. Every printed number, label and suggested action comes from code, not model-generated prose. The model lock is shared with local knowledge answers. No customer names, order IDs, descriptions, sales values or secrets are supplied to the model. No data writes, refunds, emails, revenue estimates or forecasts. These are development-only operational recommendations, not production analytics, arbitrary natural-language BI, or an autonomous agent.

## Validation
Backend tests exercise the authenticated routes, source validation, aggregation, model selection validation and fallback, using test fixtures and mocked Ollama calls. Frontend tests check accepted responses, categories, malformed/duplicate cards and focus constraints. Full local build and live model/workflow verification require the user's Windows installation.
