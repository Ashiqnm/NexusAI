import json
import unittest
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient
import httpx
import knowledge_answer as ka
from knowledge_base import retrieve_sources

SOURCE = {"document_id": "01234567-89ab-4abc-8def-0123456789ab", "title": "Demo Guide",
          "category":"other", "section":"Text","chunk_index":0, "similarity":0.42,
          "content":"Employee orientation is on Tuesdays from 10:00 AM to 12:00 PM. For portal access use NX-427."}
QUOTE = "Employee orientation is on Tuesdays from 10:00 AM to 12:00 PM."
def output(status="answered", evidence=None):
    return json.dumps({"status":status, "evidence": [{"source":1,"quote":QUOTE}] if evidence is None else evidence})

class Validation(unittest.TestCase):
    def test_verbatim(self):
        self.assertEqual(ka.validate_output(output(),ka.contexts([SOURCE])),("answered",[{"source":1,"quote":QUOTE}]))
    def test_abstain(self):
        self.assertEqual(ka.validate_output(output("insufficient_evidence",[]),ka.contexts([SOURCE])),("insufficient_evidence",[]))
    def test_fake_citation_and_quote_rejected(self):
        for result in [output(evidence=[{"source":2,"quote":QUOTE}]),
                       output(evidence=[{"source":True,"quote":QUOTE}]),
                       output(evidence=[{"source":1,"quote":QUOTE.replace("Tuesdays","Mondays")}]),
                       output(evidence=[]), output("insufficient_evidence"),
                       output(evidence=[{"source":1,"quote":QUOTE}]*2),
                       '{"status":"answered","status":"answered","evidence":[]}',
                       '{"status":"answered","evidence":[],"answer":"invented"}']:
            with self.subTest(result=result), self.assertRaises(ValueError):
                ka.validate_output(result,ka.contexts([SOURCE]))
    def test_bounded_context(self):
        long={**SOURCE,"content":"🙂"*1000+" hidden beyond the prefix"}
        c=ka.contexts([long]*5)
        self.assertLessEqual(sum(len(p["text"].encode()) for p in c),5000)
        self.assertNotIn("hidden beyond the prefix",c[0]["text"])
        with self.assertRaises(ValueError):
            ka.validate_output(output(evidence=[{"source":1,"quote":"hidden beyond the prefix"}]),c)

class OllamaContract(unittest.IsolatedAsyncioTestCase):
    async def test_retrieval_transmits_only_embedding(self):
        with patch("knowledge_base.embed",new_callable=AsyncMock,return_value=[[1]+[0]*383]),patch("knowledge_base.upstream",new_callable=AsyncMock,return_value={"status":"searched","sources":[SOURCE]}) as upstream:
            self.assertEqual(await retrieve_sources("When is orientation?"),[SOURCE])
            self.assertEqual(set(upstream.call_args.args[0]),{"action","embedding"})
    async def test_local_structured_request(self):
        reply=MagicMock()
        reply.json.return_value={"model":ka.MODEL,"done":True,"done_reason":"stop","message":{"role":"assistant","content":output()}}
        with patch("knowledge_answer.httpx.AsyncClient") as client:
            c=client.return_value.__aenter__.return_value
            c.post=AsyncMock(return_value=reply)
            self.assertEqual((await ka.select_evidence("When?",ka.contexts([SOURCE])))[0],"answered")
            self.assertEqual(c.post.call_args.args[0],"http://127.0.0.1:11434/api/chat")
            req=c.post.call_args.kwargs["json"]
            self.assertEqual(req["model"],ka.MODEL)
            self.assertFalse(req["stream"])
            self.assertEqual(req["format"],ka.SCHEMA)
            self.assertNotIn("tools",req)
            self.assertFalse(client.call_args.kwargs["trust_env"])
    async def test_unavailable_and_unverified(self):
        with patch("knowledge_answer.httpx.AsyncClient") as client:
            c=client.return_value.__aenter__.return_value
            c.post=AsyncMock(side_effect=httpx.ConnectError("offline"))
            self.assertEqual(await ka.select_evidence("When?",ka.contexts([SOURCE])),("model_unavailable",[]))
            bad=MagicMock()
            bad.json.return_value={"model":ka.MODEL,"done":True,"done_reason":"length","message":{"role":"assistant","content":output()}}
            c.post=AsyncMock(return_value=bad)
            self.assertEqual(await ka.select_evidence("When?",ka.contexts([SOURCE])),("unverified",[]))

class Route(unittest.TestCase):
    def setUp(self):
        def user(authorization: str = Header("")):
            if authorization != "Bearer fixture":
                raise HTTPException(401)
        app=FastAPI()
        ka.register_knowledge_answer(app,user)
        self.client=TestClient(app)
        self.headers={"Authorization":"Bearer fixture"}
    def test_auth_and_no_sources_skip_llm(self):
        self.assertEqual(self.client.post("/knowledge/answer",json={"question":"test"}).status_code,401)
        with patch("knowledge_answer.retrieve_sources",new_callable=AsyncMock,return_value=[]),patch("knowledge_answer.select_evidence",new_callable=AsyncMock) as model:
            r=self.client.post("/knowledge/answer",headers=self.headers,json={"question":"unknown"})
            self.assertEqual(r.json(),{"status":"insufficient_evidence","evidence":[],"sources":[]})
            model.assert_not_awaited()
            self.assertEqual(r.headers["Cache-Control"],"no-store")
    def test_answer_and_sources(self):
        with patch("knowledge_answer.retrieve_sources",new_callable=AsyncMock,return_value=[SOURCE]),patch("knowledge_answer.select_evidence",new_callable=AsyncMock,return_value=("answered",[{"source":1,"quote":QUOTE}])):
            r=self.client.post("/knowledge/answer",headers=self.headers,json={"question":"When?"})
            self.assertEqual(r.status_code,200)
            self.assertEqual(r.json()["evidence"],[{"source":1,"quote":QUOTE}])
            self.assertEqual(r.json()["sources"],[SOURCE])
    def test_validation(self):
        self.assertEqual(self.client.post("/knowledge/answer",headers=self.headers,json={"question":" "*501}).status_code,422)
        self.assertEqual(self.client.post("/knowledge/answer",headers=self.headers,json={"question":" "}).status_code,422)
