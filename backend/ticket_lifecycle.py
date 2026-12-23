"""Authenticated, manual, audited demo support status transitions."""
import re
from typing import Literal
from uuid import UUID
from fastapi import Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
try:
    from .customer_support import upstream, uid, timestamp, string, TICKET_STATUSES
except ImportError:
    from customer_support import upstream, uid, timestamp, string, TICKET_STATUSES

URL = "http://127.0.0.1:5678/webhook/nexusai-ticket-lifecycle"
ROLE = "nexus_support_ticket_manager"
TRANSITIONS = {"open": ("in_progress","escalated"), "in_progress": ("escalated","resolved"),
               "escalated": ("in_progress","resolved"), "resolved": ("in_progress","closed"), "closed": ()}
Status = Literal["open","in_progress","escalated","resolved","closed"]
def clean_reason(v):
    v=string(v,500).strip()
    if re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]",v):
        raise ValueError("Invalid reason")
    return v

class TransitionRequest(BaseModel):
    model_config=ConfigDict(extra="forbid")
    requestId: UUID
    ticketId: UUID
    fromStatus: Status
    toStatus: Status
    reason: str=Field(min_length=1,max_length=500,strict=True)
    @field_validator("requestId")
    @classmethod
    def v4(cls,v):
        if v.version!=4:raise ValueError("Request ID must be UUID v4")
        return v
    @field_validator("reason")
    @classmethod
    def reason_valid(cls,v):return clean_reason(v)
    @model_validator(mode="after")
    def transition_valid(self):
        if self.toStatus not in TRANSITIONS[self.fromStatus]:raise ValueError("Invalid status transition")
        return self
    def upstream_payload(self):
        return {"action":"transition","request_id":str(self.requestId),"ticket_id":str(self.ticketId),
                "from_status":self.fromStatus,"to_status":self.toStatus,"reason":self.reason}

def parse_event(r):
    if r["to_status"] not in TRANSITIONS.get(r["from_status"],()) or r["changed_by"]!=ROLE:raise ValueError("Invalid event")
    reason=clean_reason(r["reason"])
    if reason!=r["reason"]:raise ValueError("Invalid reason")
    request=uid(r["request_id"])
    if UUID(request).version!=4:raise ValueError("Invalid request")
    return {"request_id":request,"ticket_id":uid(r["ticket_id"]),"from_status":r["from_status"],
            "to_status":r["to_status"],"reason":reason,"changed_at":timestamp(r["changed_at"]),"changed_by":ROLE}

def parse_list(data):
    if data["status"]!="listed" or not isinstance(data["tickets"],list) or not isinstance(data["events"],list):raise ValueError("Invalid list")
    tickets=[]
    for t in data["tickets"]:
        if t["status"] not in TICKET_STATUSES:raise ValueError("Invalid state")
        tickets.append({"id":uid(t["id"]),"status":t["status"]})
    events=[parse_event(e) for e in data["events"]]
    ids={t["id"] for t in tickets}
    if len(ids)!=len(tickets) or len({e["request_id"] for e in events})!=len(events) or any(e["ticket_id"] not in ids for e in events):raise ValueError("Inconsistent history")
    return {"tickets":tickets,"events":events}

def register_ticket_lifecycle(app,get_current_user):
    @app.get("/support/ticket-lifecycle")
    async def list_status(response:Response,_user=Depends(get_current_user)):
        data=await upstream(URL,{"action":"list"})
        try:result=parse_list(data)
        except (ValueError,TypeError,KeyError,AttributeError):raise HTTPException(502,"Ticket lifecycle records invalid.") from None
        response.headers["Cache-Control"]="no-store"
        return result

    @app.post("/support/ticket-lifecycle")
    async def change_status(payload:TransitionRequest,response:Response,_user=Depends(get_current_user)):
        expected=payload.upstream_payload()
        data=await upstream(URL,expected)
        if data.get("status")=="conflict":raise HTTPException(409,"Ticket state or request changed. Refresh ticket history.")
        try:
            if data["status"] not in ("changed","already_changed"):raise ValueError("Unconfirmed status")
            event=parse_event(data["event"])
            if any(event[k]!=v for k,v in expected.items() if k!="action"):raise ValueError("Event mismatch")
        except (ValueError,TypeError,KeyError,AttributeError):raise HTTPException(502,"Status change not confirmed. Reload history.") from None
        response.headers["Cache-Control"]="no-store"
        return {"status":data["status"],"event":event}
