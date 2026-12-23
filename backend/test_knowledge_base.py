import unittest
import base64
import io
import hashlib
import uuid
from unittest.mock import AsyncMock, patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from pypdf.generic import NameObject, DictionaryObject, DecodedStreamObject
from knowledge_base import extract, checked_vector, parse_sources, register_knowledge_base

def b64(raw):
    return base64.b64encode(raw).decode()

class KnowledgeTests(unittest.TestCase):
    def test_extract_overlap_and_hash(self):
        raw = ("employee onboarding procedures " * 150).encode()
        digest, chunks = extract("guide.txt", b64(raw))
        self.assertEqual(digest, hashlib.sha256(raw).hexdigest())
        self.assertGreater(len(chunks), 1)
        self.assertTrue(all(0 < len(c["content"]) <= 650 and c["section"] == "Text" for c in chunks))

    def test_pdf_source_page(self):
        writer = PdfWriter()
        page = writer.add_blank_page(612, 792)
        font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"), NameObject("/BaseFont"): NameObject("/Helvetica")})
        page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)})})
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 20 700 Td (Knowledge test) Tj ET")
        page[NameObject("/Contents")] = writer._add_object(stream)
        buffer = io.BytesIO()
        writer.write(buffer)
        _, chunks = extract("policy.pdf", b64(buffer.getvalue()))
        self.assertEqual(chunks, [{"section": "Page 1", "content": "Knowledge test"}])

    def test_rejections(self):
        for name, data in [("x.exe", b"a"), ("../x.txt", b"a"), ("x.txt", b" "), ("x.txt", b"\xff"), ("x.txt", b"a"*20001), ("x.pdf", b"not pdf")]:
            with self.subTest(name=name), self.assertRaises(ValueError):
                extract(name, b64(data))
        for v in ([0]*384, [1]*383, [float("nan")]*384, [True]*384):
            with self.assertRaises(ValueError):
                checked_vector(v)

    def test_retrieval_contract(self):
        row = {"document_id": str(uuid.uuid4()), "title": "Policy", "category": "policy", "section": "Page 1", "chunk_index": 0, "content": "Source text", "similarity": 0.8, "secret": "omit"}
        self.assertNotIn("secret", parse_sources([row])[0])
        with self.assertRaises(ValueError):
            parse_sources([row,row])
        with self.assertRaises(ValueError):
            parse_sources([{**row,"similarity":0.2}])

    def test_routes_authenticated_and_upload_confirmed(self):
        from fastapi import Header, HTTPException
        def identity(authorization: str = Header("")):
            if authorization != "Bearer fixture":
                raise HTTPException(401)
        app = FastAPI()
        register_knowledge_base(app, identity)
        client = TestClient(app)
        self.assertEqual(client.get("/knowledge/documents").status_code,401)
        self.assertEqual(client.post("/knowledge/search",json={"question":"test"}).status_code,401)
        raw=b"Employee orientation on Tuesdays."
        h=hashlib.sha256(raw).hexdigest()
        row={"id":str(uuid.uuid4()),"title":"demo.txt","category":"other","created_at":"2026-12-22T10:00:00+00:00","chunk_count":1,"source_key":"workspace-upload:"+h,"content_hash":h}
        with patch("knowledge_base.embed", new_callable=AsyncMock, return_value=[[1]+[0]*383]) as embeddings, patch("knowledge_base.upstream", new_callable=AsyncMock, return_value={"status":"indexed","document":row}) as upstream:
            response=client.post("/knowledge/documents",headers={"Authorization":"Bearer fixture"},json={"filename":"demo.txt","category":"other","fileBase64":b64(raw)})
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.json()["document"]["chunk_count"],1)
            self.assertNotIn("content_hash", response.json()["document"])
            embeddings.assert_awaited_once()
            self.assertEqual(upstream.call_args.args[0]["hash"],h)
        with patch("knowledge_base.embed", new_callable=AsyncMock, return_value=[[1]+[0]*383]), patch("knowledge_base.upstream", new_callable=AsyncMock, return_value={"status":"indexed","document":{**row,"content_hash":"wrong"}}):
            self.assertEqual(client.post("/knowledge/documents",headers={"Authorization":"Bearer fixture"},json={"filename":"demo.txt","category":"other","fileBase64":b64(raw)}).status_code,502)

if __name__=="__main__":
    unittest.main()
