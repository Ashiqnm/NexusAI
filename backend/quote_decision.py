"""Human CRM quotation decisions, independent of model calls and legacy approvals."""
import os
from datetime import datetime
from pathlib import Path
from typing import Literal
from uuid import UUID

import httpx
from dotenv import dotenv_values
from fastapi import Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator

WEBHOOK = "http://localhost:5678/webhook/nexusai-quotation-decisions"
ROLE = "nexus_crm_quote_approver"
PATH = "/sales/quotation-decisions"

class DecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    quotationId: UUID
    decision: Literal["approved","rejected"]
    reason: str = Field(strict=True, max_length=500)

    @field_validator("reason")
    @classmethod
    def normalize_reason(cls, value):
        value = value.strip()
        if not value or "\x00" in value:
            raise ValueError("Enter a decision reason.")
        return value

def parse_row(row):
    if not isinstance(row,dict):
        raise ValueError("Invalid decision record")
    id_ = row["id"]
    if not isinstance(id_,str) or str(UUID(id_)) != id_:
        raise ValueError("Invalid quotation identifier")
    status,reason,at,by = (row[k] for k in ("status","decision_reason","decided_at","decided_by"))
    if status == "draft":
        if any(v is not None for v in (reason,at,by)):
            raise ValueError("Draft has unexpected decision data")
    elif status in ("approved","rejected"):
        if not isinstance(reason,str) or not reason.strip() or len(reason)>500 or by!=ROLE or not isinstance(at,str):
            raise ValueError("Invalid recorded decision")
        if datetime.fromisoformat(at.replace("Z","+00:00")).utcoffset() is None:
            raise ValueError("Decision timestamp missing offset")
    else:
        raise ValueError("Invalid decision status")
    return dict(id=id_,status=status,decision_reason=reason,decided_at=at,decided_by=by)

async def call_workflow(payload):
    secret=os.getenv("N8N_WEBHOOK_SECRET") or dotenv_values(Path(__file__).with_name(".env")).get("N8N_WEBHOOK_SECRET")
    if not secret:
        raise HTTPException(503,"Quotation decisions are not configured.")
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(35.0),follow_redirects=False,trust_env=False) as client:
            upstream=await client.post(WEBHOOK,headers={"X-NexusAI-Key":secret},json=payload)
        if upstream.status_code!=200:
            raise HTTPException(502,"Quotation decision workflow did not confirm the request.")
        return upstream.json()
    except httpx.TimeoutException:
        raise HTTPException(504,"Quotation decision could not be confirmed. Reload its history.")
    except (httpx.RequestError,ValueError):
        raise HTTPException(502,"Quotation decision workflow is unavailable or returned invalid data.")

def register_quote_decision(app,get_current_user):
    @app.get(PATH,summary="List CRM Quotation Decisions")
    async def list_decisions(response:Response,_user=Depends(get_current_user)):
        data=await call_workflow({"action":"list","quotationId":"00000000-0000-0000-0000-000000000000","decision":"none","reason":"none"})
        try:
            if data["status"]!="listed" or not isinstance(data["quotations"],list):
                raise ValueError("Invalid list")
            rows=[parse_row(r) for r in data["quotations"]]
            if len({r["id"] for r in rows})!=len(rows):
                raise ValueError("Duplicate quotation")
        except (KeyError,ValueError,TypeError):
            raise HTTPException(502,"Invalid quotation decision list.")
        response.headers["Cache-Control"]="no-store"
        return {"quotations":rows}

    @app.post(PATH,summary="Approve or Reject a CRM Draft")
    async def decide(payload:DecisionRequest,response:Response,_user=Depends(get_current_user)):
        expected=payload.model_dump(mode="json")
        data=await call_workflow({"action":"decide",**expected})
        if isinstance(data,dict) and data.get("status")=="conflict":
            raise HTTPException(409,"Quotation is unavailable or already decided differently. Reload its history.")
        try:
            if data["status"] not in ("decided","already_decided"):
                raise ValueError("Invalid confirmation")
            row=parse_row(data["quotation"])
            if row["id"]!=expected["quotationId"] or row["status"]!=expected["decision"] or row["decision_reason"]!=expected["reason"]:
                raise ValueError("Mismatched decision")
        except (KeyError,ValueError,TypeError):
            raise HTTPException(502,"Decision could not be confirmed. Reload its history.")
        response.headers["Cache-Control"]="no-store"
        return {"status":data["status"],"quotation":row}
