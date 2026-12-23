import json,unittest
from unittest.mock import AsyncMock,patch,MagicMock
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient
import business_insights as b

def fixture():
    return {"status":"success","metrics":{"as_of":"2026-12-23T10:00:00+00:00","scope":"Development data","revenue_available":False,"inventory":{"total_products":6,"active_products":6,"low_stock":1,"out_of_stock":1,"low_stock_threshold":10},"leads_by_status":{"qualified":3,"new":2},"orders_by_status":{"shipped":2,"delivered":1},"followups_by_status":{"pending":4,"completed":1},"quotations":[{"status":"draft","count":4,"quotation_value":500000},{"status":"approved","count":2,"quotation_value":999999}],"tickets":[{"status":"open","category":"delivery","priority":"high","count":1},{"status":"closed","category":"delivery","priority":"high","count":2},{"status":"escalated","category":"other","priority":"medium","count":1}],"overdue_orders":2}}
class Contract(unittest.TestCase):
    def test_counts(self):
        _,v=b.dashboard_counts(fixture())
        self.assertEqual(v["active_tickets"],2)
        self.assertEqual(v["urgent_tickets"],1)
        self.assertEqual(v["closed_tickets"],2)
        self.assertEqual(v["sales_leads"],5)
        self.assertEqual(v["draft_quotes"],4)
        self.assertEqual(v["approved_quotes"],2)
        self.assertNotIn("quotation_value",v)
        self.assertEqual(v["overdue_orders"],2)
    def test_fail_closed(self):
        for key,value in [("overdue_orders",-1),("revenue_available","false"),("as_of","2026-12-23"),("overdue_orders",4),("tickets",None)]:
            raw=fixture();raw["metrics"][key]=value
            with self.assertRaises(ValueError):b.dashboard_counts(raw)
        raw=fixture();raw["metrics"]["tickets"].append(raw["metrics"]["tickets"][0])
        with self.assertRaises(ValueError):b.dashboard_counts(raw)
    def test_rank(self):
        _,v=b.dashboard_counts(fixture());cards=b.candidates(v,"support")
        self.assertTrue(all(c["category"]=="support" for c in cards))
        self.assertEqual(b.validate_selection('{"ids":["urgent_tickets","closed_tickets"]}',cards),["urgent_tickets","closed_tickets"])
        for bad in ['{"ids":["overdue_orders"]}','{"ids":["urgent_tickets","urgent_tickets"]}','{"ids":["urgent_tickets"],"answer":"fake"}','{"ids":[]}', '{"ids":["urgent_tickets"],"ids":["closed_tickets"]}']:
            with self.assertRaises(ValueError):b.validate_selection(bad,cards)
        self.assertEqual(b.fallback(cards)[0],"urgent_tickets")
class Routes(unittest.TestCase):
    def setUp(self):
        self.auth_calls=0
        def auth(authorization:str=Header("")):
            self.auth_calls+=1
            if authorization!="Bearer fixture":raise HTTPException(401)
        from fastapi import Depends
        app=FastAPI()
        @app.get("/dashboard")
        def dashboard(user=Depends(auth)):
            return fixture()
        b.register_business_insights(app,auth)
        self.client=TestClient(app);self.headers={"Authorization":"Bearer fixture"}
    def test_auth_and_payload(self):
        self.assertEqual(self.client.post("/business/insights",json={"focus":"sales"}).status_code,401)
        self.assertEqual(self.client.post("/business/insights",json={"focus":"admin"},headers=self.headers).status_code,422)
        self.assertEqual(self.client.post("/business/insights",json={"focus":"sales","metrics":{}},headers=self.headers).status_code,422)
    def test_route_reuses_dashboard_auth(self):
        with patch("business_insights.rank_with_model",new_callable=AsyncMock,return_value=("local_ai",["draft_quotes","pending_followups"])) as call:
            response=self.client.post("/business/insights",json={"focus":"sales"},headers=self.headers)
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.headers["Cache-Control"],"no-store")
            self.assertEqual(response.json()["cards"][0]["count"],4)
            self.assertEqual(response.json()["cards"][1]["count"],4)
            self.assertEqual(self.auth_calls,2)
            self.assertTrue(all(x["category"]=="sales" for x in call.call_args.args[0]))
class Model(unittest.IsolatedAsyncioTestCase):
    async def test_model_and_fallback(self):
        _,values=b.dashboard_counts(fixture());cards=b.candidates(values,"inventory")
        for content,expected in [('{"ids":["out_of_stock","low_stock"]}',"local_ai"),('{"ids":["fake"]}',"rules_fallback")]:
            response=MagicMock();response.json.return_value={"model":b.MODEL,"done":True,"done_reason":"stop","message":{"role":"assistant","content":content}}
            with patch("business_insights.httpx.AsyncClient") as mock:
                inner=mock.return_value.__aenter__.return_value
                inner.post=AsyncMock(return_value=response)
                source,ids=await b.rank_with_model(cards,"inventory")
                self.assertEqual(source,expected)
                self.assertIn(ids[0],{c["id"] for c in cards})
                data=inner.post.call_args.kwargs["json"]
                self.assertNotIn("quotation_value",json.dumps(data))
                self.assertNotIn("product_name",json.dumps(data))
                self.assertEqual(data["model"],b.MODEL)
if __name__=="__main__":unittest.main()
