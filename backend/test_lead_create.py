import os
import unittest
from unittest.mock import patch, AsyncMock

from fastapi import FastAPI, HTTPException, Header
from fastapi.testclient import TestClient
import httpx
from lead_create import register_lead_create
ID="72bd32e8-f63c-4b59-b82d-26db7de66995"
CID="ea2d3578-4d82-413b-bc90-7c1ba053633b"
BODY={"requestId":ID,"customerId":CID,"sku":"LAP-001","quantity":2,"budget":"100.5"}

async def mock_auth(authorization: str | None=Header(default=None)):
    if authorization!="Bearer fake-local-test":
        raise HTTPException(401,"Sign in")
    return {"id":"mock"}

class LeadTests(unittest.TestCase):
    def setUp(self):
        app=FastAPI()
        register_lead_create(app,mock_auth)
        self.client=TestClient(app)
        self.auth={"Authorization":"Bearer fake-local-test"}

    def test_auth_and_validation_precede_write(self):
        with patch("lead_create.httpx.AsyncClient") as upstream:
            self.assertEqual(self.client.post("/sales/leads",json=BODY).status_code,401)
            for extra in [{"quantity":0},{"quantity":"2"},{"budget":3},{"budget":"0.001"},{"sku":""},{"requestId":"wrong"},{"unexpected":True}]:
                self.assertEqual(self.client.post("/sales/leads",json={**BODY,**extra},headers=self.auth).status_code,422)
            upstream.assert_not_called()

    def test_upstream_confirmation(self):
        expected={"id":ID,"customer_id":CID,"sku":"LAP-001","quantity":2,"budget":"100.50"}
        with patch.dict(os.environ,{"N8N_WEBHOOK_SECRET":"test-secret"}), patch("lead_create.httpx.AsyncClient") as upstream:
            post=upstream.return_value.__aenter__.return_value.post
            for outcome,code in [("created",201),("already_created",200),("conflict",409),("unavailable",409)]:
                post.return_value=httpx.Response(200,json={"status":outcome,"lead":expected})
                response=self.client.post("/sales/leads",json=BODY,headers=self.auth)
                self.assertEqual(response.status_code,code,response.text)
                if code<300:
                    self.assertEqual(response.headers["cache-control"],"no-store")
                    self.assertEqual(response.json()["lead"],expected)
            args=post.call_args
            self.assertEqual(args.kwargs["json"],{**BODY,"budget":"100.50"})
            self.assertEqual(args.kwargs["headers"],{"X-NexusAI-Key":"test-secret"})
            post.return_value=httpx.Response(200,json={"status":"created","lead":{**expected,"quantity":3}})
            self.assertEqual(self.client.post("/sales/leads",json=BODY,headers=self.auth).status_code,502)
            post.side_effect=httpx.ReadTimeout("timeout")
            self.assertEqual(self.client.post("/sales/leads",json=BODY,headers=self.auth).status_code,504)

if __name__=="__main__":
    unittest.main()
