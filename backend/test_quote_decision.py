import os
import unittest
from unittest.mock import patch
from fastapi import FastAPI, HTTPException, Header
from fastapi.testclient import TestClient
import httpx
from quote_decision import register_quote_decision,PATH,ROLE

ID="72bd32e8-f63c-4b59-b82d-26db7de66995"
BODY={"quotationId":ID,"decision":"approved","reason":"Reviewed, confirmed"}
DRAFT={"id":ID,"status":"draft","decision_reason":None,"decided_at":None,"decided_by":None}
DECIDED={**DRAFT,"status":"approved","decision_reason":BODY["reason"],"decided_at":"2026-12-22T10:00:00+00:00","decided_by":ROLE}

async def auth(authorization:str|None=Header(default=None)):
    if authorization!="Bearer local-test": raise HTTPException(401,"Sign in")
    return {"id":"test"}

class DecisionTests(unittest.TestCase):
    def setUp(self):
        app=FastAPI()
        register_quote_decision(app,auth)
        self.client=TestClient(app)
        self.headers={"Authorization":"Bearer local-test"}

    def test_auth_and_validation(self):
        with patch("quote_decision.httpx.AsyncClient") as gateway:
            self.assertEqual(self.client.get(PATH).status_code,401)
            self.assertEqual(self.client.post(PATH,json=BODY).status_code,401)
            for extra in [{"reason":" "},{"reason":"x"*501},{"reason":12},{"reason":"abc\x00"},{"decision":"draft"},{"quotationId":"bad"},{"decided_by":"someone"}]:
                self.assertEqual(self.client.post(PATH,json={**BODY,**extra},headers=self.headers).status_code,422)
            gateway.assert_not_called()

    def test_list(self):
        with patch.dict(os.environ,{"N8N_WEBHOOK_SECRET":"secret"}),patch("quote_decision.httpx.AsyncClient") as gateway:
            post=gateway.return_value.__aenter__.return_value.post
            for rows,code in [([],200),([DRAFT],200),([DECIDED],200),([DRAFT,DRAFT],502),([{**DECIDED,"decided_by":"other"}],502),([{**DECIDED,"decided_at":"2026-12-22T10:00:00"}],502),([{**DRAFT,"decision_reason":"bad"}],502)]:
                post.return_value=httpx.Response(200,json={"status":"listed","quotations":rows})
                r=self.client.get(PATH,headers=self.headers)
                self.assertEqual(r.status_code,code,r.text)
                if code==200:self.assertEqual(r.json()["quotations"],rows)
            self.assertEqual(post.call_args.kwargs["json"]["action"],"list")

    def test_decision_and_replay(self):
        with patch.dict(os.environ,{"N8N_WEBHOOK_SECRET":"secret"}),patch("quote_decision.httpx.AsyncClient") as gateway:
            post=gateway.return_value.__aenter__.return_value.post
            for outcome,code in [("decided",200),("already_decided",200),("conflict",409)]:
                post.return_value=httpx.Response(200,json={"status":outcome,"quotation":DECIDED})
                r=self.client.post(PATH,json={**BODY,"reason":"  "+BODY["reason"]+"  "},headers=self.headers)
                self.assertEqual(r.status_code,code,r.text)
                if code==200:
                    self.assertEqual(r.json()["quotation"],DECIDED)
                    self.assertEqual(r.headers["cache-control"],"no-store")
            self.assertEqual(post.call_args.kwargs["json"],{"action":"decide",**BODY})
            self.assertEqual(post.call_args.kwargs["headers"],{"X-NexusAI-Key":"secret"})
            for changes in [{"decision_reason":"different"},{"id":"ea2d3578-4d82-413b-bc90-7c1ba053633b"},{"status":"rejected"}]:
                post.return_value=httpx.Response(200,json={"status":"decided","quotation":{**DECIDED,**changes}})
                self.assertEqual(self.client.post(PATH,json=BODY,headers=self.headers).status_code,502)
            post.side_effect=httpx.ReadTimeout("test")
            self.assertEqual(self.client.post(PATH,json=BODY,headers=self.headers).status_code,504)

if __name__=="__main__":unittest.main()
