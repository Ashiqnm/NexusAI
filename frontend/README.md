# NexusAI Frontend

React + Vite frontend for the NexusAI multi-agent business application.
It talks **only** to your FastAPI backend (`http://127.0.0.1:8000`) through a Vite
development proxy. It never contacts n8n, Supabase, Groq, Gemini or Ollama.

> Local development only. There is no login or authentication yet.

## Quick start (Windows PowerShell)

```powershell
cd "$env:USERPROFILE\NexusAI\frontend"
npm install
npm run dev
```

Open http://localhost:5173. Start your FastAPI backend first (in its own terminal,
the way you normally do) and confirm it answers:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload and the `/api` proxy (http://localhost:5173) |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serves the built `dist/` locally with the same proxy (http://localhost:4173) |

## What is live and what is planned

| Area | Status |
|---|---|
| AI Chat | Live: sends to `POST /api/chat` |
| Backend status pill | Live: `GET /api/health` (proves FastAPI answers, nothing more) |
| Sales, Knowledge Base, Customer Support, Business Intelligence pages | Planned. Placeholder pages marked "Not connected yet". No data is shown |
| File / document upload | Planned. The paperclip is disabled |
| Login / user accounts | Planned for a later phase |

Read **LEARNING_GUIDE.md** for how everything works and the full verification checklist.
