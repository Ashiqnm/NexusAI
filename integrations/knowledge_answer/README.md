# NexusAI Local Knowledge Answers V1

Adds a local, read-only extractive RAG answer mode to the authenticated Knowledge Base. Existing documents, retrieval-only search, other modules, n8n credential bindings, and the private database schema are unchanged. No new workflow or database password.

**Requirements:** NexusAI commit `Implement authenticated RAG knowledge base`, existing Python virtual environment/Node installation, working Knowledge Base workflow, Ollama with `all-minilm:22m` and `qwen3:4b-instruct-2507-q4_K_M`. Stop the FastAPI/Vite terminals, extract the update, run install.py once with the existing backend virtual environment's Python. The installer checks the previous milestone and verifies replaced file hashes before changes. It runs Python and JavaScript tests and Vite build, restoring source files on failure (generated build output may remain). It does not commit automatically.

Restart both services using the existing commands. Keep Docker, n8n and Ollama running.

## How it works
- `POST /knowledge/answer` uses the existing authenticated embedding and similarity retrieval path. As before, the query embedding is sent to n8n/Supabase and matching passages return to FastAPI.
- Only the question and bounded source excerpts go to the local Qwen3 model at loopback. The model selects at most three verbatim evidence quotations with source indices. The backend validates that every quotation appears in its supplied source and refuses to display fabricated output. The frontend independently checks the citations and renders plain text. Sources remain inspectable in all result states.
- This is **extractive** Q&A, not free-form synthesis; the model selects relevant excerpts instead of generating unsupported prose. Quote validation proves the words occur in the source, not that the selection is semantically correct, complete, current or authoritative. No guarantee of hallucination-free or exhaustive answers. Conflicts and insufficient evidence should cause abstention, but inspect sources.
- No sources: skip generation; model unavailable, truncated output, malformed JSON, unknown citation or non-verbatim quote: fail closed with a clear result. No LLM tool calls or business actions. No generated answer is saved.
- Source context is limited to five retrieval results and at most 1000 UTF-8 bytes from each, for a total 5000 bytes. Full retrieved passages remain visible. Context 4096 and bounded inference output suit the development laptop; performance depends on local hardware. Use approved non-sensitive demo documents only in this shared development library.
- No new dependencies (uses installed httpx), cloud LLM or Gemini fallback.

## End-to-end tests on the user's PC
1. Ask AI: `When is employee orientation?` Expected verified quote from NexusAI-Knowledge-Test.txt about Tuesdays, 10:00 AM to 12:00 PM. Click citation [1] to inspect the passage.
2. Ask AI: `How do I request employee portal access?` Expected quote includes NX-427.
3. Ask AI: `What is the population of Mars?` Expected insufficient evidence when no source passes retrieval or no passage answers.
4. Ask AI: `What is the CEO salary?` Expected insufficient evidence. False matches may occur; no generated prose can be shown unless verbatim.
5. Search passages instead of Ask AI, confirm original retrieval functionality.
6. Verify document counts remain unchanged, then commit source files.

Tests in the installer mock model HTTP to test the exact local API, retrieval shape, failure modes and authenticated route. The real model's retrieval and answer selection must be verified on the user's local system.

Ollama API reference: https://docs.ollama.com/api/chat and https://docs.ollama.com/capabilities/structured-outputs
