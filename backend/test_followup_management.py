import os,unittest
from unittest.mock import patch
from fastapi import FastAPI,HTTPException,Header
from fastapi.testclient import TestClient
import httpx
from followup_management import register_followup_management,PATH,ROLE
Q="72bd32e8-f63c-4b59-b82d-26db7de66995"
L="ea2d3578-4d82-413b-bc90-7c1ba053633b"
F="c501916d-a95a-4c25-9e4d-d644c3a622f3"
AT="2026-12-23T10:00:00.000Z"
BODY={"quotationId":Q,"scheduledAt":AT,"channel":"phone"}
ROW={"id":F,"lead_id":L,"quotation_id":Q,"scheduled_at":AT,"channel":"phone","status":"pending","completed_at":None,"crm_resolved_at":None,"crm_resolved_by":None}
DONE={**ROW,"status":"completed","completed_at":AT,"crm_resolved_at":AT,"crm_resolved_by":ROLE}
async def auth(authorization:str|None=Header(default=None)):
    if authorization!="Bearer test":raise HTTPException(401,"Sign in")
    return {"id":"test"}
class FollowupTests(unittest.TestCase):
    def setUp(self):
        app=FastAPI();register_followup_management(app,auth);self.c=TestClient(app);self.h={"Authorization":"Bearer test"}
    def test_auth_validation(self):
        with patch("followup_management.httpx.AsyncClient") as g:
            self.assertEqual(self.c.get(PATH).status_code,401)
            self.assertEqual(self.c.post(PATH+"/schedule",json=BODY).status_code,401)
            self.assertEqual(self.c.post(PATH+"/resolve",json={"followupId":F,"outcome":"completed"}).status_code,401)
            for extra in [{"scheduledAt":"2026-12-23T10:00"},{"scheduledAt":"2026-02-30T10:00:00.000Z"},{"channel":"sms"},{"quotationId":"bad"},{"status":"completed"}]:
                self.assertEqual(self.c.post(PATH+"/schedule",json={**BODY,**extra},headers=self.h).status_code,422)
            self.assertEqual(self.c.post(PATH+"/resolve",json={"followupId":F,"outcome":"pending"},headers=self.h).status_code,422)
            g.assert_not_called()
    def test_list(self):
        with patch.dict(os.environ,{"N8N_WEBHOOK_SECRET":"secret"}),patch("followup_management.httpx.AsyncClient") as g:
            post=g.return_value.__aenter__.return_value.post
            for quotes,rows,code in [([],[],200),([Q],[ROW],200),([Q],[DONE],200),([],[ROW],502),([Q,Q],[],502),([Q],[ROW,ROW],502),([Q],[{**DONE,"crm_resolved_at":None}],502)]:
                post.return_value=httpx.Response(200,json={"status":"listed","quote_ids":quotes,"followups":rows})
                self.assertEqual(self.c.get(PATH,headers=self.h).status_code,code)
    def test_schedule_replay_conflict(self):
        with patch.dict(os.environ,{"N8N_WEBHOOK_SECRET":"secret"}),patch("followup_management.httpx.AsyncClient") as g:
            post=g.return_value.__aenter__.return_value.post
            for outcome,row,code in [("scheduled",ROW,200),("already_scheduled",DONE,200),("conflict",ROW,409),("scheduled",{**ROW,"channel":"other"},502)]:
                post.return_value=httpx.Response(200,json={"status":outcome,"followup":row})
                self.assertEqual(self.c.post(PATH+"/schedule",json=BODY,headers=self.h).status_code,code)
            self.assertEqual(post.call_args.kwargs["json"]["target"],Q)
            self.assertEqual(post.call_args.kwargs["headers"],{"X-NexusAI-Key":"secret"})
    def test_resolve_confirmation(self):
        with patch.dict(os.environ,{"N8N_WEBHOOK_SECRET":"secret"}),patch("followup_management.httpx.AsyncClient") as g:
            post=g.return_value.__aenter__.return_value.post
            for status,row,code in [("resolved",DONE,200),("already_resolved",DONE,200),("conflict",DONE,409),("resolved",ROW,502),("resolved",{**DONE,"completed_at":None},502)]:
                post.return_value=httpx.Response(200,json={"status":status,"followup":row})
                self.assertEqual(self.c.post(PATH+"/resolve",json={"followupId":F,"outcome":"completed"},headers=self.h).status_code,code)
            post.side_effect=httpx.ReadTimeout("test")
            self.assertEqual(self.c.post(PATH+"/resolve",json={"followupId":F,"outcome":"completed"},headers=self.h).status_code,504)
