import base64,json,unittest
from unittest.mock import AsyncMock, patch, MagicMock
from fastapi import FastAPI,Header,HTTPException
from fastapi.testclient import TestClient
import customer_support as s
from uuid import uuid4

ORDER={"id":str(uuid4()),"order_number":"DEMO-1","status":"shipped","ordered_at":"2026-12-01T10:00:00+00:00","tracking_number":None,"estimated_delivery":None,"delivered_at":None,"customer_id":str(uuid4()),"customer_name":"Demo Customer","company_name":None,"items":[{"product_id":str(uuid4()),"sku":"DEMO","name":"Demo item","quantity":2}]}
REQ={"requestId":str(uuid4()),"orderId":ORDER["id"],"category":"delivery","priority":"medium","description":"Demo issue, with quotes and commas."}
TICKET={"id":str(uuid4()),"request_key":REQ["requestId"],"order_id":REQ["orderId"],"customer_id":ORDER["customer_id"],"status":"open","category":REQ["category"],"priority":REQ["priority"],"description":REQ["description"],"created_at":"2026-12-23T08:00:00+00:00"}

class Contract(unittest.TestCase):
    def test_orders(self):
        self.assertEqual(s.parse_orders([]),[])
        self.assertEqual(s.parse_orders([{**ORDER,"secret":"omit"}]),[ORDER])
        for invalid in [[ORDER,ORDER],[{**ORDER,"status":"unknown"}],[{**ORDER,"items":[{**ORDER["items"][0],"quantity":True}]}],[{**ORDER,"estimated_delivery":"2026-02-31"}]]:
            with self.assertRaises(ValueError):s.parse_orders(invalid)
    def test_tickets(self):
        t=s.parse_ticket(TICKET)
        self.assertNotIn("request_key",t)
        self.assertEqual(t["description"],REQ["description"])
        with self.assertRaises(ValueError):s.parse_tickets([TICKET,TICKET])
        with self.assertRaises(ValueError):s.parse_ticket({**TICKET,"priority":"critical"})
    def test_payload(self):
        self.assertEqual(s.CreateTicket(**{**REQ,"description":" Hello "}).description,"Hello")
        for bad in [{"description":" "},{"description":"\x00"},{"requestId":"00000000-0000-0000-0000-000000000000"},{"category":"fake"},{"customerId":ORDER["customer_id"]}]:
            with self.assertRaises(ValueError):s.CreateTicket(**{**REQ,**bad})

class Routes(unittest.TestCase):
    def setUp(self):
        def identity(authorization:str=Header("")):
            if authorization!="Bearer fixture":raise HTTPException(401)
        app=FastAPI();s.register_customer_support(app,identity)
        self.c=TestClient(app);self.headers={"Authorization":"Bearer fixture"}
    def test_auth(self):
        for route in ["/support/orders","/support/tickets"]:
            self.assertEqual(self.c.get(route).status_code,401)
        self.assertEqual(self.c.post("/support/tickets",json=REQ).status_code,401)
    def test_read(self):
        with patch("customer_support.upstream",new_callable=AsyncMock,return_value={"status":"listed","orders":[ORDER]}) as call:
            result=self.c.get("/support/orders",headers=self.headers)
            self.assertEqual(result.json(),{"orders":[ORDER]})
            self.assertEqual(result.headers["Cache-Control"],"no-store")
            call.assert_awaited_once_with(s.ORDERS_URL)
        with patch("customer_support.upstream",new_callable=AsyncMock,return_value={"status":"listed","tickets":[TICKET]}):
            self.assertEqual(self.c.get("/support/tickets",headers=self.headers).json(),{"tickets":[s.parse_ticket(TICKET)]})
    def test_creation_confirmation_and_retry(self):
        for status in ["created","already_created"]:
            with patch("customer_support.upstream",new_callable=AsyncMock,return_value={"status":status,"ticket":TICKET}) as call:
                r=self.c.post("/support/tickets",headers=self.headers,json=REQ)
                self.assertEqual(r.status_code,200)
                self.assertEqual(r.json()["ticket"],s.parse_ticket(TICKET))
                payload=call.call_args.args[1]
                self.assertNotIn("customer_id",payload)
                self.assertEqual(payload["request_id"],REQ["requestId"])
        for result,expected in [({"status":"conflict"},409),({"status":"created","ticket":{**TICKET,"description":"changed"}},502),({"status":"created","ticket":{**TICKET,"request_key":str(uuid4())}},502)]:
            with patch("customer_support.upstream",new_callable=AsyncMock,return_value=result):
                self.assertEqual(self.c.post("/support/tickets",headers=self.headers,json=REQ).status_code,expected)

class Upstream(unittest.IsolatedAsyncioTestCase):
    async def test_static_payload_encoding(self):
        res=MagicMock();res.json.return_value={"status":"listed"}
        with patch.dict("os.environ",{"N8N_WEBHOOK_SECRET":"fixture-secret"}),patch("customer_support.httpx.AsyncClient") as mock:
            c=mock.return_value.__aenter__.return_value
            c.post=AsyncMock(return_value=res)
            payload={"action":"create","description":"quotes, \"and commas\""}
            await s.upstream(s.TICKETS_URL,payload)
            kwargs=c.post.call_args.kwargs
            self.assertEqual(json.loads(base64.b64decode(kwargs["json"]["payload64"])),payload)
            self.assertEqual(kwargs["headers"],{"X-NexusAI-Key":"fixture-secret"})
            self.assertFalse(mock.call_args.kwargs["trust_env"])

if __name__=="__main__":unittest.main()
