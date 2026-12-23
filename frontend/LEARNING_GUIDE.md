# NexusAI Frontend: Learning Guide

This guide has three parts:

1. [Setup and run](#1-setup-and-run-windows-powershell) (exact commands)
2. [How it works](#2-how-it-works) (the concepts, with the real code)
3. [Verification checklist and test cases](#3-verification-checklist-and-test-cases)

A note on honesty: I built and tested this frontend against a **mock** of your
backend that follows the contract you described (`GET /health`, `POST /chat`).
I could not reach your real FastAPI, n8n or Supabase from my environment, so your
first run against the real backend is the real integration test. Section 3 tells
you exactly what to look for.

---

## Implementation plan (what was built and why)

| Step | Decision |
|---|---|
| 1. Network layer first | One file (`services/api.js`) owns all `fetch` calls, timeouts and error translation. UI code never touches `fetch`. |
| 2. State in hooks | `useChat` (conversation) and `useHealth` (backend status) hold all logic. Components only display things. |
| 3. Small components | Sidebar, Header, ChatWindow, ChatMessage, ChatInput... each with one job. |
| 4. Safe by default | Markdown rendered through React (no raw HTML, no images), nothing stored in the browser, no automatic retries. |
| 5. Honest UI | Planned modules are labelled "Not connected yet". No sample answers or fake metrics anywhere. |
| 6. Prove it | Every error path (422, 500, 502, 503, 504, offline, malformed) was exercised with a mock backend. |

---

## 1. Setup and run (Windows PowerShell)

### 1.1 Place the project

Extract the zip so the folder lands at:

```
%USERPROFILE%\NexusAI\frontend
```

Your existing `backend` folder next to it is not touched by anything in this project.

### 1.2 Check your tools

```powershell
node -v      # expect v22.21.0 (Vite 8 needs 20.19+ or 22.12+)
npm -v
```

### 1.3 Install dependencies (once)

```powershell
cd "$env:USERPROFILE\NexusAI\frontend"
npm install
```

This installs only: `react`, `react-dom`, `react-markdown`, `remark-gfm`, `lucide-react`
(runtime) and `vite`, `@vitejs/plugin-react` (build tooling). All free and open source.

### 1.4 Start the backend (Terminal 1)

Start FastAPI the way you already do, from your backend folder. Then confirm:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

Expected output: `project: NexusAI` and `status: running`.

### 1.5 Start the frontend (Terminal 2)

```powershell
cd "$env:USERPROFILE\NexusAI\frontend"
npm run dev
```

Open **http://localhost:5173**. The header should show **Backend online**.

Prove the proxy works (this is the browser's route to FastAPI):

```powershell
Invoke-RestMethod http://localhost:5173/api/health
```

### 1.6 Production build

```powershell
npm run build
npm run preview     # serves dist/ at http://localhost:4173 with the same proxy
```

### 1.7 If something goes wrong

| Symptom | Fix |
|---|---|
| PowerShell says "running scripts is disabled" when you run `npm` | Run `npm.cmd install` / `npm.cmd run dev` instead, or once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| Header says **Backend offline** | Backend isn't running or isn't on port 8000. Start it, then click the refresh icon in the header |
| Port 5173 is busy | Vite automatically uses the next port (5174...) and prints the address it chose |
| You changed `vite.config.js` | Stop (`Ctrl+C`) and restart `npm run dev`. Config changes are not hot-reloaded |
| Backend is on another port | PowerShell: `$env:NEXUS_BACKEND_URL = "http://127.0.0.1:9000"; npm run dev` |

---

## 2. How it works

### 2.1 The big picture

```
Browser (React app)            Vite dev server              FastAPI              n8n Supervisor + agents
http://localhost:5173   --->   proxies /api/*   --->   http://127.0.0.1:8000  --->  (HTTPX + secret header)
   fetch("/api/chat")          strips "/api"              POST /chat                  Sales / RAG / Support / BI
```

The browser only ever talks to **one origin** (the Vite server). Secrets (the n8n header
value, database passwords, model keys) exist only in your Python backend.

### 2.2 Project map

```
frontend/
  index.html                  page shell, loads src/main.jsx
  vite.config.js              dev server + the /api proxy
  dev-tools/mock-backend.py   TEST-ONLY fake backend (never part of the app)
  src/
    main.jsx                  mounts <App /> into the page
    App.jsx                   owns shared state, composes the layout
    App.css / index.css       layout + components / design tokens + base styles
    config/constants.js       limits, suggestions, capabilities, planned modules
    services/api.js           ALL network code + error translation
    hooks/useChat.js          conversation state, session ID, request lifecycle
    hooks/useHealth.js        backend online/offline/checking
    utils/                    ids.js (UUIDs), validation.js, clipboard.js
    components/
      Sidebar, Header, ConnectionStatus
      ChatView  (page)  ->  ChatWindow -> ChatMessage -> MarkdownContent
                            Suggestions, ChatInput, CapabilitiesPanel
      ModulePlaceholder, TypingIndicator, Logo
```

### 2.3 How React state manages chat messages

State is data that, when it changes, makes React redraw the screen. `useChat` keeps three pieces:

```js
const [sessionId, setSessionId] = useState(() => generateId())
const [messages, setMessages]   = useState([])      // the conversation
const [isLoading, setIsLoading] = useState(false)   // is a request pending?
```

Each message is a plain object: `{ id, role, content, createdAt }` where `role` is
`'user'`, `'assistant'` or `'error'`.

**State is never edited in place.** To add a message we make a new array:

```js
setMessages((prev) => [...prev, createMessage('assistant', reply.output)])
```

`prev` is the latest array; `[...prev, newItem]` copies it and appends. React sees a new array
and redraws. `ChatWindow` simply maps over `messages`:

```jsx
{messages.map((m) => <ChatMessage key={m.id} message={m} />)}
```

The `key` (a unique id) lets React update only what changed.

Messages live **only in memory**. Refresh the page and the conversation is gone. That is
deliberate: chat data can be sensitive, so nothing is written to `localStorage`.

**Refs vs state.** `useChat` also uses `useRef` for three values (`sessionRef`, `loadingRef`,
`abortRef`). A ref is a box whose contents you can change *without* redrawing, and async code always
reads its *current* value. State would give a function that started earlier a stale copy. That is
how we stop a fast double-click from sending twice before React has re-rendered.

### 2.4 How fetch communicates with FastAPI

Everything is in `services/api.js`. The core is one helper, `request()`:

```js
const response = await fetch('/api/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ chatInput, sessionId }),
  signal: controller.signal,      // lets us cancel or time out
})
if (!response.ok) throw await errorFromResponse(response)
const data = await response.json()
```

Key points to understand:

- `fetch` returns a **Promise**. `await` pauses *this function* (not the whole page) until it resolves.
- `fetch` only *rejects* on network failure. A 500 or 422 still "succeeds", so we check `response.ok`.
- `JSON.stringify` turns the object into the text FastAPI expects.
- **Timeout**: a timer calls `controller.abort()` after 100 s (your backend gives up at 90 s, so
  its own 504 normally arrives first).
- **Response validation**: we do not trust the reply. `sendChat` requires `output` to be a non-empty string
  and, if `status` exists, to equal `"success"`. Anything else becomes a "malformed response" error.
  We only read fields your API documents (`status`, `sessionId`, `output`).

### 2.5 How the Vite proxy works

Browsers block pages from calling a *different origin* (port 5173 calling port 8000) unless the
server sends CORS headers. Rather than change your Python backend, we make the browser think everything
is one origin. In `vite.config.js`:

```js
proxy: {
  '/api': {
    target: 'http://127.0.0.1:8000',
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api/, ''),
  },
}
```

What happens to a request:

1. Browser sends `POST http://localhost:5173/api/chat` (same origin, so no CORS check).
2. Vite sees the `/api` prefix and forwards it to `http://127.0.0.1:8000`.
3. `rewrite` removes `/api`, so FastAPI receives `POST /chat`.
4. FastAPI's reply travels back the same way.

Things worth knowing:

- **The proxy exists only in `npm run dev` and `npm run preview`.** A real deployment needs a reverse proxy
  (nginx, Caddy, a cloud gateway) doing the same job, plus authentication. That is a later phase.
- We use `127.0.0.1` instead of `localhost` because on some Windows setups `localhost` resolves to
  IPv6 (`::1`) while uvicorn listens on IPv4, giving confusing "connection refused" errors.
- If FastAPI is not running at all, the proxy answers `502` with a custom header
  (`X-NexusAI-Proxy-Error`). That lets the UI say "backend not running" instead of mixing it up with a
  genuine `502` from FastAPI (usually "n8n didn't answer").

### 2.6 How session IDs work

```js
const [sessionId, setSessionId] = useState(() => generateId())   // crypto.randomUUID()
```

- Created **once** per conversation, then sent with every message. Your backend/n8n use it to keep that
  conversation's memory together.
- **New conversation** creates a fresh UUID, empties the messages, clears the draft and cancels any pending request.
- A session ID is a **label, not a password.** Anyone who knows it could use it. Real
  authentication (accounts, tokens) is a future phase, and nothing here pretends otherwise.
- `crypto.randomUUID()` only exists on `https://` pages and `http://localhost`. If you open the dev server from a phone
  using a LAN address, it is undefined, so `utils/ids.js` has a fallback built on `crypto.getRandomValues`.

**Why isolation needs care.** Imagine you ask a slow question, then click New conversation. The old
answer arrives 30 s later. It must not appear in the new conversation. `useChat` handles this twice:

```js
// 1. New conversation cancels the in-flight request
abortRef.current?.abort()
// 2. Even if a reply sneaks through, we check which session it belongs to
if (sessionRef.current !== requestSession) return
```

Cancelling only stops the **browser** waiting. n8n may still finish the work on the server.

### 2.7 How loading and error states are handled

**Loading.** One request goes through these steps:

```
sendMessage(text)
  validate (1-2000 chars)      -> invalid? return an error, keep the text in the box
  add the user bubble          -> appears instantly
  loadingRef = true, isLoading = true
      -> TypingIndicator shows ("Still working... 12s" after 8 s)
      -> Send button disabled, Enter ignored (no duplicate submissions)
  await sendChat(...)
  success -> add assistant bubble       failure -> add an error bubble
  finally -> isLoading = false
```

**Errors.** `api.js` converts every failure into an `ApiError` with a friendly `userMessage`:

| Situation | What the person sees (summary) |
|---|---|
| FastAPI not running | "Can't reach the NexusAI backend. Make sure the FastAPI server is running at http://127.0.0.1:8000" |
| Network failure | "Network error: the request did not reach the server..." |
| HTTP 400 / 422 | "The backend rejected this message as invalid" (+ a short, safe field hint) |
| HTTP 500 | "...ran into an internal error... check the FastAPI terminal" |
| HTTP 502 | "...could not get a valid answer from the AI workflow (502)... check that n8n is running" |
| HTTP 503 | "The service is temporarily unavailable (503)" |
| HTTP 504 | "The AI workflow took too long (504)... check before repeating an action" |
| No reply in 100 s | "No reply arrived within 100 seconds... check before resending" |
| Not JSON / missing `output` | "...could not be read" / "...empty or in an unexpected format" |

Design rules behind this:

- **Raw server text is never displayed.** Stack traces or internal details could leak. Only our own sentences (plus a short validation hint on 422) are shown. In development the raw body goes to the browser console for *you* to debug.
- **No automatic retries.** A retry can burn tokens or repeat a business action (for example, send a quotation twice). The error bubble offers **Edit and resend**, which only puts the text back in the box. You press Send.
- **No fake answers.** When the API fails you see an error bubble, never invented content.
- The health pill says **Backend online** only if `/health` answered. It never claims n8n, Supabase or the five agents are healthy, because `/health` cannot know that.
- If a chat request fails because the backend is unreachable, the app re-checks `/health` once so the pill stays truthful. There is no background polling.

### 2.8 How components communicate

React has two rules: **data flows down through props; events flow up through callback props.**
`App` owns the shared state ("lifting state up"):

```
                         App
        owns: useHealth(), useChat(), draft, activeView, sidebar flags
          |
          |-- Sidebar ......... props: activeView, collapsed, onNavigate, onNewConversation
          |-- Header .......... props: title, health  ---> ConnectionStatus (onRefresh -> useHealth.refresh)
          '-- ChatView ........ props: chat, draft, onDraftChange, health
                |-- ChatWindow -> ChatMessage -> MarkdownContent
                |-- Suggestions ...... onPick(prompt)   --up--> ChatView.fillDraft --> App.setDraft
                '-- ChatInput ........ onSubmit(text)   --up--> useChat.sendMessage
```

Example, step by step: you click the "Check stock levels" chip.

1. `Suggestions` calls `onPick(prompt)` (an event going **up**).
2. `ChatView.fillDraft` calls `onDraftChange(prompt)` which is `setDraft` inside `App`.
3. `App` re-renders and passes the new `draft` **down** to `ChatInput` as `value`.
4. `ChatInput` shows it. Nothing is sent until you press Send.

This is why `ChatInput` is a *controlled component*: the text lives in the parent, so any component can fill it.

`App` keeps `useChat` above the pages, so switching to a placeholder page and back does **not** lose your conversation.

### 2.9 Security choices (and what is deliberately not claimed)

| Rule | How it is met |
|---|---|
| Never render AI output as HTML | `react-markdown` builds React elements; no `dangerouslySetInnerHTML`; raw HTML in replies is dropped (`skipHtml`) |
| Block tracking images in AI text | Markdown images are replaced with their alt text, so the browser never fetches a model-chosen URL |
| Safe links | `javascript:` URLs are stripped; links open with `rel="noopener noreferrer nofollow"` |
| No secrets in the browser | The frontend has no keys or env values; it only knows `/api/health` and `/api/chat` |
| No chat data at rest | No `localStorage` / `sessionStorage` use |
| No fake auth | No login screen; the sidebar says "Local development, No login yet" |
| Not for public hosting | The dev proxy has no authentication. Do not expose `npm run dev --host` on a network you don't trust |

---

## 3. Verification checklist and test cases

Tick each box. Tests 1 to 4, 6, 7, 8 work with your **real backend**. Test 5 needs the **mock backend** for
codes you can't trigger on demand.

### Using the mock backend (for test 5)

`dev-tools/mock-backend.py` is a tiny fake server (Python standard library, no install). Replies start with
`[MOCK BACKEND]` so they can't be confused with real answers.

```powershell
# Terminal 1 (mock on port 8001, so it can't clash with your real backend)
cd "$env:USERPROFILE\NexusAI\frontend"
python dev-tools\mock-backend.py

# Terminal 2 (point the proxy at the mock)
cd "$env:USERPROFILE\NexusAI\frontend"
$env:NEXUS_BACKEND_URL = "http://127.0.0.1:8001"
npm run dev
```

When done: `Ctrl+C` in both terminals, then `Remove-Item Env:NEXUS_BACKEND_URL`.

### Test 1: Backend online / offline status

| # | Steps | Expected |
|---|---|---|
| 1a | Start FastAPI, open the app | Pill shows **Checking connection** briefly, then green **Backend online** |
| 1b | Stop FastAPI (`Ctrl+C`), click the refresh icon in the header | Red **Backend offline** and a red banner at the top of the chat |
| 1c | With it stopped, type a message and press Enter | Error bubble "Can't reach the NexusAI backend...". No invented answer |
| 1d | Restart FastAPI, click refresh | Back to green; banner disappears |
| 1e | Open DevTools (F12) -> Network and wait one minute | No repeating requests (no polling) |

### Test 2: Successful chat request

| # | Steps | Expected |
|---|---|---|
| 2a | Click the **Check stock levels** chip | Text appears in the input. **Nothing is sent yet** |
| 2b | Press Enter | Your bubble appears, then a loading indicator, then NexusAI's real answer with bold text and list rendered |
| 2c | DevTools -> Network -> `chat` | Request URL `/api/chat`, method POST, status 200. Payload has only `chatInput` and `sessionId` (a UUID). Response has `status`, `sessionId`, `output` |
| 2d | Click **Copy** under the answer, paste somewhere | The raw Markdown text is pasted; button briefly says **Copied** |
| 2e | Send a second message | Same `sessionId` in the payload |

### Test 3: Input validation

| # | Steps | Expected |
|---|---|---|
| 3a | Press Enter with an empty box | Red hint "Type a message before sending." and no request |
| 3b | Type only spaces, press Enter | Same; nothing sent |
| 3c | PowerShell: `'x' * 2001 \| Set-Clipboard`, paste in the box | Counter turns red (2,001 / 2,000), Send disabled, Enter sends nothing |
| 3d | Paste exactly 2000 characters (`'x' * 2000 \| Set-Clipboard`) | Send enabled |
| 3e | Type `line one`, Shift+Enter, `line two` | Two lines, nothing sent. Enter alone sends |

### Test 4: Loading indicator

Use the mock and type `[mock:slow]` (replies after 12 s). With the real backend any question works.

| # | Steps | Expected |
|---|---|---|
| 4a | Send it | Animated dots + "NexusAI is working on it..." |
| 4b | While waiting | Send button is greyed and says **Sending**; pressing Enter again sends nothing (check Network: still one `chat` request) |
| 4c | Wait about 8 s | Text changes to "Still working... 8s. Complex questions can take up to 90 seconds." |
| 4d | Reply arrives | Indicator disappears, Send re-enabled |

### Test 5: Backend error handling (mock backend)

Send each phrase; each must produce a **red "Message not delivered" bubble** (never a normal answer) and
exactly **one** request in Network (no auto-retry).

| Type this | Expected message mentions |
|---|---|
| `[mock:422]` | "rejected this message as invalid" |
| `[mock:500]` | "internal error" |
| `[mock:502]` | "502 Bad Gateway" and n8n |
| `[mock:503]` | "temporarily unavailable (503)" |
| `[mock:504]` | "504 Gateway Timeout" |
| `[mock:malformed]` | "empty or in an unexpected format" |
| `[mock:notjson]` | "could not be read" |

Also check: no stack trace, no raw server text in any bubble. Click **Edit and resend**: the text returns to the box and nothing is sent.

Bonus: `[mock:html]` returns a reply containing `<script>`, an `<img onerror=...>`, a tracking image and a
`javascript:` link. You should see only plain text plus "[image: tracking pixel]", with no alert and no broken-image icon. `[mock:markdown]` shows headings, a table, code and a link.

### Test 6: New conversation session isolation

| # | Steps | Expected |
|---|---|---|
| 6a | Send a message; note the `Session xxxxxxxx` label under the input and `sessionId` in Network | UUID A |
| 6b | Type a draft, click **New conversation** | Messages and draft cleared, welcome screen, new session label |
| 6c | Send a message | Payload `sessionId` is a different UUID (B) |
| 6d | (Mock) send `[mock:slow]`, immediately click **New conversation**, wait 15 s | The late reply **never** appears. Send works at once; next payload has a fresh UUID |
| 6e | Refresh the page | Conversation gone (nothing stored in the browser) |

### Test 7: Mobile responsiveness

In Edge/Chrome press `Ctrl+Shift+M` (device toolbar) and choose a phone width (390 px), then also try 820 px and 1280 px.

| # | Check | Expected |
|---|---|---|
| 7a | Layout | No horizontal page scroll at any width |
| 7b | Menu | Hamburger opens a slide-in drawer; **Esc**, the dark overlay, or any nav item closes it |
| 7c | Composer | Text box on one line; Send is an icon-only button; suggestion chips scroll sideways |
| 7d | Wide table (`[mock:markdown]`) | Table scrolls *inside* its bubble; page doesn't |
| 7e | Capabilities panel | Visible only on wide screens (1180 px and up) |
| 7f | Desktop | The panel-icon button in the header collapses the sidebar to icons and back |

> Testing from a real phone? Prefer DevTools. `npm run dev -- --host` exposes your dev server (and through the proxy, your backend) to everyone on the Wi-Fi network, with no login. If you do it, use a trusted network and stop it afterwards.

### Test 8: Production build

```powershell
cd "$env:USERPROFILE\NexusAI\frontend"
npm run build
```

Expected: ends with `built in ...ms`, no errors, and a `dist` folder containing `index.html` and `assets\`.

```powershell
npm run preview
```

Open http://localhost:4173 and repeat tests 1, 2 and 6 quickly. They should behave identically.

### Not tested here (be aware)

- Your real FastAPI + n8n + models were not reachable from my environment, so real answer quality, real latency and real error bodies are for you to confirm in Tests 1 and 2.
- If your real backend returns a field the docs don't mention (for example, `agent`), the UI ignores it on purpose. Add support only after confirming it is stable.

---

## 4. What to build next

When the backend gains real endpoints, the placeholder pages can be replaced one at a time. A sensible order:

1. Add the backend endpoint (for example, a read-only product list).
2. Add a function for it in `services/api.js` (validation + error mapping reuse `request()`).
3. Add a small hook (like `useHealth`) and replace that module's `ModulePlaceholder`.
4. Only then remove the "Soon" badge for that module.

Authentication comes before any public deployment: users, tokens held by the backend, and real per-user sessions.
