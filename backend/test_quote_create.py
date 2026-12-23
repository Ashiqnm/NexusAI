import os
import unittest
from unittest.mock import patch
from fastapi import FastAPI, HTTPException, Header
from fastapi.testclient import TestClient
import httpx
from quote_create import register_quote_create,calculate_amounts

ID="72bd32e8-f63c-4b59-b82d-26db7de66995"
LID="ea2d3578-4d82-413b-bc90-7c1ba053633b"
BODY={"requestId":ID,"leadId":LID,"quantity":37,"unitPrice":"1249","discountPercent":"12","gstPercent":"18"}

async def mock_auth(authorization:str|None=Header(default=None)):
    if authorization!="Bearer fake-local-test": raise HTTPException(401,"Sign in")
    return {"id":"mock"}

class QuoteTests(unittest.TestCase):
    def setUp(self):
        app=FastAPI()
        register_quote_create(app,mock_auth)
        self.client=TestClient(app)
        self.auth={"Authorization":"Bearer fake-local-test"}

    def test_rounding(self):
        self.assertEqual(calculate_amounts(37,"1249","12","18"),{"base_amount":"46213.00","discount_amount":"5545.56","subtotal":"40667.44","gst_amount":"7320.14","final_total":"47987.58"})
        self.assertEqual(calculate_amounts(1,"0.05","10","10")["final_total"],"0.04")
        self.assertEqual(calculate_amounts(10000,"100000","0","100")["final_total"],"2000000000.00")

    def test_auth_validation_before_write(self):
        with patch("quote_create.httpx.AsyncClient") as upstream:
            self.assertEqual(self.client.post("/sales/quotations",json=BODY).status_code,401)
            for extra in [{"quantity":0},{"quantity":"2"},{"unitPrice":1},{"unitPrice":"100001"},{"discountPercent":"101"},{"gstPercent":"-1"},{"gstPercent":"0.001"},{"status":"approved"},{"requestId":"wrong"}]:
                self.assertEqual(self.client.post("/sales/quotations",json={**BODY,**extra},headers=self.auth).status_code,422)
            upstream.assert_not_called()

    def test_exact_confirmation(self):
        q={"id":ID,"lead_id":LID,"quantity":37,"unit_price":"1249.00","discount_percent":"12.00","gst_percent":"18.00","status":"draft",**calculate_amounts(37,"1249","12","18")}
        with patch.dict(os.environ,{"N8N_WEBHOOK_SECRET":"test-secret"}),patch("quote_create.httpx.AsyncClient") as upstream:
            post=upstream.return_value.__aenter__.return_value.post
            for outcome,code in [("created",201),("already_created",200),("conflict",409),("unavailable",409)]:
                post.return_value=httpx.Response(200,json={"status":outcome,"quotation":q})
                response=self.client.post("/sales/quotations",headers=self.auth,json=BODY)
                self.assertEqual(response.status_code,code,response.text)
                if code<300:
                    self.assertEqual(response.headers["cache-control"],"no-store")
                    self.assertEqual(response.json()["quotation"],q)
            self.assertEqual(post.call_args.kwargs["json"],{**BODY,"unitPrice":"1249.00","discountPercent":"12.00","gstPercent":"18.00"})
            self.assertEqual(post.call_args.kwargs["headers"],{"X-NexusAI-Key":"test-secret"})
            for mismatch in [{"final_total":"999.00"},{"status":"approved"},{"lead_id":"wrong"}]:
                post.return_value=httpx.Response(200,json={"status":"created","quotation":{**q,**mismatch}})
                self.assertEqual(self.client.post("/sales/quotations",headers=self.auth,json=BODY).status_code,502)
            post.side_effect=httpx.ReadTimeout("timeout")
            self.assertEqual(self.client.post("/sales/quotations",headers=self.auth,json=BODY).status_code,504)

if __name__=="__main__":unittest.main()
