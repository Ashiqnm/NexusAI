# Local development runbook

This is a startup and troubleshooting guide for the existing installed MVP. It is not a complete fresh provisioning script and does not contain credentials.

## Components and requirements

- Windows development machine, Git, Node/npm, Python 3.11-compatible virtual environment, Docker Desktop and the previously configured local n8n installation.
- Existing Supabase development project, private database schemas, auth account, applied foundation and incremental migrations, and narrowly scoped n8n DB credentials.
- Existing frontend configuration in its local environment: the project URL and publishable key (not a service-role or secret key).
- Existing backend environment: server-side webhook configuration and header authentication secret; any other existing auth settings retained.
- Ollama with the already installed `all-minilm:22m` and `qwen3:4b-instruct-2507-q4_K_M` tags.
- Published n8n workflows for the corresponding APIs. Do not reapply migrations or overwrite existing workflows blindly.

## Startup

Open Docker Desktop and ensure the existing n8n container is running. Keep Ollama running. In PowerShell:

```powershell
ollama list
```

Backend terminal (leave running):

```powershell
cd "$env:USERPROFILE\NexusAI\backend"
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

Frontend terminal (leave running):

```powershell
cd "$env:USERPROFILE\NexusAI\frontend"
npm run dev
```

Open http://localhost:5173 and sign in. The health indicator should show backend online. n8n is available on the existing local port 5678; Ollama on 11434; FastAPI on 8000. Vite forwards relative /api requests to FastAPI during development. These are development services, not an internet deployment. Do not enable public binding without a separately reviewed security design.

## Verification and tests

Use a separate terminal for test commands:

```powershell
cd "$env:USERPROFILE\NexusAI\backend"
.\.venv\Scripts\python.exe -m unittest discover
cd "$env:USERPROFILE\NexusAI\frontend"
node --test dev-tools/*-contract.test.mjs
npm run build
```

The frontend tests validate response contracts using fixtures. Backend tests use mocked API/model calls where appropriate. They do not run against production data. The SQL rollback tests shipped with integration milestones are separate; do not run them on a live production system.

## Troubleshooting

| Symptom | First check |
|---|---|
| Backend offline | FastAPI terminal running and health endpoint responding |
| Business snapshot unavailable | Docker/n8n running; correct workflow published; header credential and relevant role connection working |
| Model unavailable | Ollama running and expected model tags installed; no other long inference blocking local model |
| No policy answer | Indexed document content exists; document has readable text; question relevant to source passages |
| Installation says working tree is dirty | Review Git changes; do not discard or reset them automatically |
| Chunk-size warning but successful build | Build completed; bundle optimization is future work |
| Uncertain write outcome | Check the recorded records and retry the identical pending request through UI; do not create a new request blindly |

## Data and credentials

Keep DB administrator and limited-role passwords, n8n header secret, cloud model credentials if used and database connection details private. Do not paste secret values into chat, screenshots, README, Git commands or issue trackers. Use only demo/non-sensitive data until production authorization and handling are reviewed.

For public portfolio work see [Release checklist](RELEASE_CHECKLIST.md).
