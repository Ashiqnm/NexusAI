import unittest,json
from unittest.mock import AsyncMock,MagicMock,patch
from fastapi import FastAPI, Header, HTTPException, Depends
from fastapi.testclient import TestClient
import supervisor as s
from test_business_insights import fixture as dashboard_fixture
from test_customer_support import ORDER

def catalog():
    return {"status":"success","catalog":{"as_of":"2026-12-23T12:00:00+00:00","products":[{"sku":"ACC-002","name":"USB-C Hub (Demo)","unit_price":"1200.00","stock_quantity":0},{"sku":"MON-001","name":"24-inch Monitor (Demo)","unit_price":"12500.00","stock_quantity":8},{"sku":"LAP-001","name":"Dell Laptop (Demo)","unit_price":"55000.00","stock_quantity":40}]}}
class Contracts(unittest.TestCase):
    def test_routes(self):
        self.assertEqual(s.validate_routes('{"routes":["out_of_stock","knowledge"]}'),["out_of_stock","knowledge"])
        self.assertEqual(s.validate_routes('{"routes":[]}'),[])
        for bad in ['{"routes":["delete"]}','{"routes":["stock","stock"]}','{"routes":["stock"],"url":"http://fake"}','{"routes":["stock"],"routes":["prices"]}','{"routes":["stock","prices","knowledge","order_status"]}']:
            with self.assertRaises(ValueError):s.validate_routes(bad)
    def test_catalog(self):
        report=s.catalog_report("out_of_stock",catalog(),"Which products are out of stock?")
        self.assertEqual(report["items"],[s.item("USB-C Hub (Demo)",0,"ACC-002 · units in stock")])
        self.assertEqual(s.catalog_report("prices",catalog(),"What is the price of LAP-001?")["items"][0]["value"],"55000.00")
        self.assertEqual(s.catalog_report("low_stock",catalog(),"What is low stock?")["items"][0]["value"],"8")
        self.assertEqual(s.catalog_report("out_of_stock",catalog(),"Is LAP-001 out of stock?")["status"],"no_match")
        bad=catalog();bad["catalog"]["products"][0]["unit_price"]=12
        with self.assertRaises(ValueError):s.catalog_data(bad)
    def test_support_and_bi(self):
        self.assertEqual(s.order_report({},"What is my order status?")["status"],"clarify")
        o={**ORDER,"order_number":"DEMO-ORD-1002"}
        result=s.order_report({"orders":[o]},"DEMO-ORD-1002")["items"][0]
        self.assertEqual(result["label"],"DEMO-ORD-1002")
        self.assertNotIn(o["customer_name"],json.dumps(result))
        self.assertEqual(s.order_report({"orders":[o]},"DEMO-ORD-9999")["items"][0]["value"],"Not found")
        self.assertEqual(s.dashboard_report("support_summary",dashboard_fixture())["items"][0]["value"],"2")
        self.assertEqual(s.dashboard_report("business_summary",dashboard_fixture())["items"][0]["label"],"Overdue orders")
    def test_knowledge(self):
        raw={"status":"answered","evidence":[{"source":1,"quote":"Report damaged products within 48 hours."}],"sources":[{"title":"Demo policy","section":"Damage","content":"Report damaged products within 48 hours."}]}
        self.assertEqual(s.knowledge_report(raw)["items"][0]["value"],raw["evidence"][0]["quote"])
        raw["evidence"][0]["quote"]="Seven days."
        with self.assertRaises(ValueError):s.knowledge_report(raw)
class Routes(unittest.TestCase):
    def setUp(self):
        def auth(authorization:str=Header("")):
            if authorization!="Bearer fixture":raise HTTPException(401)
        app=FastAPI();self.dashboard_calls=0
        @app.get("/sales/catalog")
        def products(user=Depends(auth)):return catalog()
        @app.get("/dashboard")
        def dashboard(user=Depends(auth)):
            self.dashboard_calls+=1
            return dashboard_fixture()
        @app.post("/knowledge/answer")
        def knowledge(user=Depends(auth)):
            return {"status":"insufficient_evidence","evidence":[],"sources":[]}
        s.register_supervisor(app,auth)
        self.c=TestClient(app);self.headers={"Authorization":"Bearer fixture"};self.url="/supervisor/query"
    def test_auth_and_validation(self):
        self.assertEqual(self.c.post(self.url,json={"question":"hi"}).status_code,401)
        self.assertEqual(self.c.post(self.url,headers=self.headers,json={"question":" ","routes":["stock"]}).status_code,422)
        self.assertEqual(self.c.post(self.url,headers=self.headers,json={"question":"Hello"}).json()["status"],"greeting")
    def test_multi_route(self):
        with patch("supervisor.route_question",new_callable=AsyncMock,return_value=("routed",["out_of_stock","sales_summary","support_summary"])):
            r=self.c.post(self.url,headers=self.headers,json={"question":"What stock, sales and support need attention?"})
            self.assertEqual(r.status_code,200);self.assertEqual(r.headers["Cache-Control"],"no-store")
            reply=r.json();self.assertEqual(len(reply["results"]),3)
            self.assertEqual(reply["results"][0]["items"][0]["value"],"0")
            self.assertEqual(self.dashboard_calls,1)
    def test_unsupported_no_read(self):
        with patch("supervisor.route_question",new_callable=AsyncMock,return_value=("unsupported",[])),patch("supervisor.internal_read",new_callable=AsyncMock) as read:
            r=self.c.post(self.url,headers=self.headers,json={"question":"Delete all orders."})
            self.assertEqual(r.json(),{"status":"unsupported","routes":[],"results":[]})
            read.assert_not_awaited()
class Router(unittest.IsolatedAsyncioTestCase):
    async def test_only_structured_routes(self):
        res=MagicMock();res.json.return_value={"model":s.MODEL,"done":True,"message":{"role":"assistant","content":'{"routes":["stock"]}'}}
        with patch("supervisor.httpx.AsyncClient") as mock:
            c=mock.return_value.__aenter__.return_value;c.post=AsyncMock(return_value=res)
            self.assertEqual(await s.route_question("Show stock"),("routed",["stock"]))
            res.json.return_value["message"]["content"]='{"routes":["update"]}'
            self.assertEqual(await s.route_question("update data"),("unverified",[]))
            request=c.post.call_args.kwargs["json"]
            self.assertNotIn("tools",request);self.assertEqual(request["model"],s.MODEL)
if __name__=="__main__":unittest.main()
