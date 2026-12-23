import unittest
from uuid import uuid4
from unittest.mock import AsyncMock, patch
from fastapi import FastAPI, Header, HTTPException
from fastapi.testclient import TestClient
import ticket_lifecycle as s
REQ={"requestId":str(uuid4()),"ticketId":str(uuid4()),"fromStatus":"open","toStatus":"in_progress","reason":"Reviewed demo issue."}
EVENT={"request_id":REQ["requestId"],"ticket_id":REQ["ticketId"],"from_status":"open","to_status":"in_progress","reason":REQ["reason"],"changed_at":"2026-12-23T10:00:00+00:00","changed_by":s.ROLE}
LIST={"status":"listed","tickets":[{"id":REQ["ticketId"],"status":"in_progress"}],"events":[EVENT]}
class Contract(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(s.TransitionRequest(**REQ).upstream_payload()["request_id"],REQ["requestId"])
        self.assertEqual(s.parse_list(LIST)["events"],[EVENT])
    def test_invalid(self):
        for bad in [{"toStatus":"closed"},{"fromStatus":"closed"},{"reason":" "},{"reason":"\x00"},{"extra":"bad"},{"requestId":"00000000-0000-0000-0000-000000000000"}]:
            with self.assertRaises(ValueError):s.TransitionRequest(**{**REQ,**bad})
        for bad in [{**LIST,"tickets":[]},{**LIST,"events":[EVENT,EVENT]},{**LIST,"events":[{**EVENT,"changed_by":"user"}]}]:
            with self.assertRaises(ValueError):s.parse_list(bad)
class Routes(unittest.TestCase):
    def setUp(self):
        def identity(authorization:str=Header("")):
            if authorization!="Bearer fixture":raise HTTPException(401)
        app=FastAPI();s.register_ticket_lifecycle(app,identity)
        self.c=TestClient(app);self.headers={"Authorization":"Bearer fixture"};self.url="/support/ticket-lifecycle"
    def test_auth(self):
        self.assertEqual(self.c.get(self.url).status_code,401)
        self.assertEqual(self.c.post(self.url,json=REQ).status_code,401)
    def test_list(self):
        with patch("ticket_lifecycle.upstream",new_callable=AsyncMock,return_value=LIST):
            r=self.c.get(self.url,headers=self.headers)
            self.assertEqual(r.status_code,200);self.assertEqual(r.headers["Cache-Control"],"no-store")
    def test_change(self):
        for status in ["changed","already_changed"]:
            with patch("ticket_lifecycle.upstream",new_callable=AsyncMock,return_value={"status":status,"event":EVENT}) as call:
                r=self.c.post(self.url,headers=self.headers,json=REQ)
                self.assertEqual(r.status_code,200);self.assertEqual(r.json()["event"],EVENT)
                call.assert_awaited_once_with(s.URL,s.TransitionRequest(**REQ).upstream_payload())
        for v,code in [({"status":"conflict"},409),({"status":"changed","event":{**EVENT,"reason":"bad"}},502)]:
            with patch("ticket_lifecycle.upstream",new_callable=AsyncMock,return_value=v):
                self.assertEqual(self.c.post(self.url,headers=self.headers,json=REQ).status_code,code)
        with patch("ticket_lifecycle.upstream",new_callable=AsyncMock) as call:
            self.assertEqual(self.c.post(self.url,headers=self.headers,json={**REQ,"toStatus":"closed"}).status_code,422)
            call.assert_not_awaited()
if __name__=="__main__":unittest.main()
