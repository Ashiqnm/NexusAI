# NexusAI — Obsidian Gold Authentication Update

This is a focused source-code update for the NexusAI frontend with the Obsidian Gold theme. It
does not replace package.json, package-lock.json, Vite configuration,
backend files, environment files or existing agents. The four existing
updated files are App.jsx, Sidebar.jsx, useChat.js and services/api.js.

## Prerequisites
- FastAPI 1.1.0 running on 127.0.0.1:8000 with GET /me and protected POST /chat.
- @supabase/supabase-js installed with a pinned version (2.120.1 verified on
  the developer's machine).
- frontend/.env.local contains VITE_SUPABASE_URL and
  VITE_SUPABASE_PUBLISHABLE_KEY. Do NOT put private keys or JWTs in that file.
- Create an authorized, confirmed user in Supabase and set the backend
  allowed user ID as previously configured.

## Install on Windows
1. Stop only the Vite terminal (Ctrl+C); keep FastAPI and n8n running.
2. Save the update ZIP to Downloads.
3. In a separate PowerShell terminal, extract it over the existing frontend:
   `Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\NexusAI-Auth-Black-Gold.zip" -DestinationPath "$env:USERPROFILE\NexusAI\frontend" -Force`
   Review the changed source files using git status and git diff.
   Do not overwrite local customizations without checking them first.
4. In the frontend directory, run npm run build. Then npm run dev.
5. Visit http://localhost:5173.

## How the code works
- services/supabase.js initializes the browser SDK using a publishable key.
  The SDK manages the session in sessionStorage; reloads of the same tab can
  preserve login. Plaintext passwords and conversation history are not stored
  by the app. Session tokens remain browser-sensitive data.
- AuthGate.jsx handles email/password sign-in, auth events, backend profile
  verification, logout, and blocked-access states. The original chat mounts
  only after verification.
- services/api.js sends Authorization: Bearer with user tokens to /api/me
  and /api/chat. It never sends these tokens to n8n. /api/health stays public.
- useChat.js stops the current chat when authorization fails, without
  automatically resending messages.
- App.jsx and Sidebar.jsx show the verified workspace and a Sign out button.
- AuthGate.css shares the existing obsidian black and champagne-gold design system.
- Signing out discards the local chat UI and cancels pending fetches. A server
  request that already started could still complete. Supabase logout does
  not retroactively invalidate all issued access JWTs before expiry.

## Tests (avoid unnecessary AI token use)
1. Unauthenticated: login form appears. /me without Authorization rejects.
2. Correct email/password: command center appears and the signed-in email
   is shown in the sidebar. FastAPI logs a successful /me request.
3. Sign out using the icon next to your email: login screen returns.
4. Sign in again, send a single read-only inventory question, confirm a real
   reply. Only this test uses agent/model tokens.
5. Do not share any access tokens, passwords or private keys in screenshots.

## Verification status
The JavaScript API client was checked using mocked requests (no credentials
or AI calls), including missing tokens, authorization errors, successful
profile/chat payloads, and mismatched session responses. The original
frontend sources were preserved, apart from the four listed updates.
The complete Vite build and actual login still need to be tested on Windows
with the installed dependencies and real backend. This is a local single-user
MVP; employee permissions, production hosting/security hardening and
conversation history persistence are separate milestones.
