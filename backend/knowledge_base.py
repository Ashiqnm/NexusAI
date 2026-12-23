"""Private development knowledge index; local embeddings, no generated answers."""
import asyncio
import base64
import binascii
import hashlib
import io
import json
import math
import os
import re
from pathlib import Path
from datetime import datetime
from typing import Literal
from uuid import UUID

import httpx
from dotenv import dotenv_values
from fastapi import Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field
from pypdf import PdfReader

MODEL = "all-minilm:22m"
DIM = 384
MAX_BYTES = 1024 * 1024
MAX_CHARS = 20000
MAX_CHUNKS = 40
MAX_PAGES = 20
CATEGORIES = ("policy", "manual", "faq", "sop", "other")
URL = "http://127.0.0.1:5678/webhook/nexusai-knowledge-base"
OLLAMA = "http://127.0.0.1:11434/api/embed"

class Upload(BaseModel):
    model_config = ConfigDict(extra="forbid")
    filename: str = Field(min_length=1, max_length=150, strict=True)
    category: Literal["policy", "manual", "faq", "sop", "other"]
    fileBase64: str = Field(min_length=4, max_length=4 * ((MAX_BYTES + 2) // 3), strict=True)

class Search(BaseModel):
    model_config = ConfigDict(extra="forbid")
    question: str = Field(min_length=1, max_length=500, strict=True)

def extract(filename, encoded):
    if re.search(r"[\\/\x00-\x1f\x7f]", filename) or not filename.strip():
        raise ValueError("Invalid filename")
    ext = Path(filename).suffix.lower()
    if ext not in (".txt", ".md", ".pdf"):
        raise ValueError("Unsupported file")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError("Invalid file encoding") from None
    if not raw or len(raw) > MAX_BYTES:
        raise ValueError("File size limit")
    if ext == ".pdf":
        if not raw.startswith(b"%PDF-"):
            raise ValueError("Invalid PDF")
        try:
            reader = PdfReader(io.BytesIO(raw), strict=False)
            if reader.is_encrypted or not 1 <= len(reader.pages) <= MAX_PAGES:
                raise ValueError("PDF page limit or encryption")
            sections = [(f"Page {i + 1}", page.extract_text() or "") for i, page in enumerate(reader.pages)]
        except Exception:
            raise ValueError("Unreadable PDF") from None
    else:
        sections = [("Text", raw.decode("utf-8-sig", errors="strict"))]
    if sum(len(s) for _, s in sections) > MAX_CHARS:
        raise ValueError("Extracted text limit")
    chunks = []
    for section, value in sections:
        value = re.sub(r"\s+", " ", value).strip()
        if "\x00" in value or re.search(r"[\x01-\x08\x0e-\x1f\x7f]", value):
            raise ValueError("Invalid document text")
        start = 0
        while start < len(value):
            end = min(len(value), start + 650)
            if end < len(value):
                split = value.rfind(" ", start + 300, end)
                if split > start:
                    end = split
            part = value[start:end].strip()
            if part:
                chunks.append({"section": section, "content": part})
            if end == len(value):
                break
            start = end - 90
            next_space = value.find(" ", start, min(end, start + 40))
            if next_space != -1:
                start = next_space + 1
    if not chunks or len(chunks) > MAX_CHUNKS:
        raise ValueError("No readable text or too many sections")
    return hashlib.sha256(raw).hexdigest(), chunks

def checked_vector(vector):
    if not isinstance(vector, list) or len(vector) != DIM:
        raise ValueError("Embedding dimension")
    if any(type(x) not in (float, int) or not math.isfinite(x) or abs(x) > 1e6 for x in vector):
        raise ValueError("Embedding values")
    if not any(x != 0 for x in vector):
        raise ValueError("Zero embedding")
    return vector

async def embed(texts):
    try:
        async with asyncio.timeout(120):
            async with httpx.AsyncClient(timeout=45, trust_env=False, follow_redirects=False) as client:
                vectors = []
                for start in range(0, len(texts), 8):
                    batch = texts[start:start+8]
                    r = await client.post(OLLAMA, json={"model": MODEL, "input": batch, "truncate": False})
                    r.raise_for_status()
                    data = r.json()
                    if data.get("model") != MODEL or len(data["embeddings"]) != len(batch):
                        raise ValueError("Unexpected embedding response")
                    vectors.extend(checked_vector(v) for v in data["embeddings"])
                return vectors
    except (httpx.HTTPError, TimeoutError, ValueError, TypeError, KeyError, AttributeError):
        raise HTTPException(503, "Local embeddings unavailable. Check Ollama and the model.") from None

async def upstream(payload):
    secret = os.getenv("N8N_WEBHOOK_SECRET") or dotenv_values(Path(__file__).with_name(".env")).get("N8N_WEBHOOK_SECRET")
    if not secret:
        raise HTTPException(503, "Knowledge workflow is not configured.")
    encoded = base64.b64encode(json.dumps(payload, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()).decode()
    try:
        async with httpx.AsyncClient(timeout=35, trust_env=False, follow_redirects=False) as client:
            result = await client.post(URL, headers={"X-NexusAI-Key": secret}, json={"payload64": encoded})
        result.raise_for_status()
        data = result.json()
        if not isinstance(data, dict):
            raise ValueError("Unexpected response")
        return data
    except httpx.TimeoutException:
        raise HTTPException(504, "Knowledge status unconfirmed. Reload the document list.") from None
    except (httpx.HTTPError, ValueError):
        raise HTTPException(502, "Knowledge workflow unavailable or invalid.") from None

def bounded(value, maximum):
    if not isinstance(value, str) or not 1 <= len(value) <= maximum or not value.strip():
        raise ValueError("Invalid text")
    return value

def parse_doc(row):
    timestamp = bounded(row["created_at"], 50)
    if datetime.fromisoformat(timestamp.replace("Z", "+00:00")).tzinfo is None:
        raise ValueError("Invalid timestamp")
    count = row["chunk_count"]
    if type(count) is not int or count < 0 or row["category"] not in CATEGORIES:
        raise ValueError("Invalid document metadata")
    return {"id": str(UUID(row["id"])), "title": bounded(row["title"], 300), "category": row["category"],
            "created_at": timestamp, "chunk_count": count,
            "origin": "upload" if bounded(row["source_key"], 200).startswith("workspace-upload:") else "existing"}

def parse_sources(rows):
    if not isinstance(rows, list) or len(rows) > 5:
        raise ValueError("Invalid sources")
    out = []
    for row in rows:
        similarity, index = row["similarity"], row["chunk_index"]
        if type(similarity) not in (int, float) or not math.isfinite(similarity) or not 0.35-1e-9 <= similarity <= 1+1e-9:
            raise ValueError("Invalid similarity")
        if type(index) is not int or index < 0 or row["category"] not in CATEGORIES:
            raise ValueError("Invalid source")
        out.append({"document_id": str(UUID(row["document_id"])), "title": bounded(row["title"], 300),
                    "category": row["category"], "section": bounded(row["section"], 300),
                    "chunk_index": index, "content": bounded(row["content"], 4000), "similarity": similarity})
    if len({(r["document_id"], r["chunk_index"]) for r in out}) != len(out):
        raise ValueError("Duplicate source")
    return out

async def retrieve_sources(question):
    question = question.strip()
    if not question:
        raise HTTPException(422, "Enter a question.")
    vector = (await embed([question]))[0]
    data = await upstream({"action": "search", "embedding": vector})
    try:
        if data["status"] != "searched":
            raise ValueError("Invalid search")
        return parse_sources(data["sources"])
    except (ValueError, TypeError, KeyError, AttributeError):
        raise HTTPException(502, "Invalid knowledge search response.") from None

def register_knowledge_base(app, get_current_user):
    @app.get("/knowledge/documents")
    async def documents(response: Response, _user=Depends(get_current_user)):
        data = await upstream({"action": "list"})
        try:
            if data["status"] != "listed" or not isinstance(data["documents"], list):
                raise ValueError("Invalid list")
            rows = [parse_doc(row) for row in data["documents"]]
            if len({r["id"] for r in rows}) != len(rows):
                raise ValueError("Duplicate document")
        except (ValueError, TypeError, KeyError, AttributeError):
            raise HTTPException(502, "Invalid knowledge library response.") from None
        response.headers["Cache-Control"] = "no-store"
        return {"documents": rows}

    @app.post("/knowledge/documents")
    async def upload(payload: Upload, response: Response, _user=Depends(get_current_user)):
        try:
            digest, chunks = await asyncio.to_thread(extract, payload.filename, payload.fileBase64)
        except (ValueError, UnicodeError):
            raise HTTPException(422, "Unsupported or unreadable file. Use a readable PDF/text file within the limits.") from None
        vectors = await embed([c["content"] for c in chunks])
        data = await upstream({"action": "ingest", "hash": digest, "title": payload.filename, "category": payload.category,
                               "chunks": [{**c, "embedding": v} for c, v in zip(chunks, vectors)]})
        if data.get("status") == "conflict":
            raise HTTPException(409, "Upload not confirmed. Reload the library before retrying.")
        try:
            if data["status"] not in ("indexed", "already_indexed"):
                raise ValueError("Invalid result")
            row = data["document"]
            doc = parse_doc(row)
            if row["content_hash"] != digest or row["source_key"] != "workspace-upload:" + digest or doc["chunk_count"] < 1:
                raise ValueError("Mismatched document")
            if data["status"] == "indexed" and (doc["chunk_count"] != len(chunks) or doc["title"] != payload.filename or doc["category"] != payload.category):
                raise ValueError("Unconfirmed index")
        except (ValueError, TypeError, KeyError, AttributeError):
            raise HTTPException(502, "Indexing not confirmed. Reload the document list.") from None
        response.headers["Cache-Control"] = "no-store"
        return {"status": data["status"], "document": doc}

    @app.post("/knowledge/search")
    async def search(payload: Search, response: Response, _user=Depends(get_current_user)):
        sources = await retrieve_sources(payload.question)
        response.headers["Cache-Control"] = "no-store"
        return {"sources": sources}
