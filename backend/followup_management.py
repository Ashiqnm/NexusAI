"""Authenticated manual CRM follow-up management. No messages are sent."""
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Literal
from uuid import UUID
import httpx
from dotenv import dotenv_values
from fastapi import Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator

PATH="/sales/followup-management"
WEBHOOK="http://localhost:5678/webhook/nexusai-followup-management"
ROLE="nexus_crm_followup_writer"
CHANNELS=("email","phone","other")
TERMINAL=("completed","cancelled")
DUMMY={"target":"00000000-0000-0000-0000-000000000000","scheduledAt":"2000-01-01T00:00:00.000Z","channel":"none","outcome":"none"}

def instant(value):
    if not isinstance(value,str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)",value):
        raise ValueError("Invalid timestamp")
    parsed=datetime.fromisoformat(value.replace("Z","+00:00"))
    if parsed.utcoffset() is None: raise ValueError("Missing UTC offset")
    return parsed

def identifier(value):
    if not isinstance(value,str) or str(UUID(value))!=value: raise ValueError("Invalid ID")
    return value

class ScheduleRequest(BaseModel):
    model_config=ConfigDict(extra="forbid")
    quotationId:UUID
    scheduledAt:str=Field(strict=True,max_length=40)
    channel:Literal["email","phone","other"]
    @field_validator("scheduledAt")
    @classmethod
    def valid_date(cls,v):
        if not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z",v) or not 2000<=instant(v).year<=2100:
            raise ValueError("Use a UTC date/time")
        return v

class ResolveRequest(BaseModel):
    model_config=ConfigDict(extra="forbid")
    followupId:UUID
    outcome:Literal["completed","cancelled"]

def parse_row(row):
    if not isinstance(row,dict):raise ValueError("Invalid follow-up")
    keys=("id","lead_id","quotation_id","scheduled_at","channel","status","completed_at","crm_resolved_at","crm_resolved_by")
    r={k:row[k] for k in keys}
    for k in ("id","lead_id","quotation_id"):identifier(r[k])
    instant(r["scheduled_at"])
    if r["channel"] not in CHANNELS:raise ValueError("Invalid channel")
    if r["status"]=="pending":
        if any(r[k] is not None for k in ("completed_at","crm_resolved_at","crm_resolved_by")):raise ValueError("Invalid pending follow-up")
    elif r["status"] in TERMINAL:
        resolved=instant(r["crm_resolved_at"])
        if r["crm_resolved_by"]!=ROLE:raise ValueError("Invalid audit role")
        if r["status"]=="completed" and instant(r["completed_at"])!=resolved:raise ValueError("Invalid completion time")
        if r["status"]=="cancelled" and r["completed_at"] is not None:raise ValueError("Cancelled follow-up marked completed")
    else:raise ValueError("Invalid status")
    return r

async def upstream(payload):
    secret=os.getenv("N8N_WEBHOOK_SECRET") or dotenv_values(Path(__file__).with_name(".env")).get("N8N_WEBHOOK_SECRET")
    if not secret:raise HTTPException(503,"Follow-up management is not configured.")
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(35.0),follow_redirects=False,trust_env=False) as client:
            result=await client.post(WEBHOOK,headers={"X-NexusAI-Key":secret},json=payload)
        if result.status_code!=200:raise HTTPException(502,"Follow-up workflow did not confirm the request.")
        return result.json()
    except httpx.TimeoutException:raise HTTPException(504,"Follow-up status could not be confirmed. Reload the records.")
    except (ValueError,httpx.RequestError):raise HTTPException(502,"Follow-up workflow is unavailable or returned invalid data.")

def confirmation(data,outcomes):
    if not isinstance(data,dict):raise ValueError("Unexpected response")
    if data.get("status")=="conflict":raise HTTPException(409,"Follow-up unavailable, already scheduled differently, or already resolved. Reload the records.")
    if data.get("status") not in outcomes:raise ValueError("Unconfirmed follow-up")
    return parse_row(data["followup"])

def register_followup_management(app,get_current_user):
    @app.get(PATH,summary="List CRM Follow-up Management Records")
    async def list_followups(response:Response,_user=Depends(get_current_user)):
        data=await upstream({"action":"list",**DUMMY})
        try:
            if data["status"]!="listed" or not isinstance(data["quote_ids"],list) or not isinstance(data["followups"],list):raise ValueError("Invalid list")
            quotes=[identifier(q) for q in data["quote_ids"]]
            rows=[parse_row(r) for r in data["followups"]]
            if len(set(quotes))!=len(quotes) or len({r["id"] for r in rows})!=len(rows) or len({r["quotation_id"] for r in rows})!=len(rows) or any(r["quotation_id"] not in quotes for r in rows):raise ValueError("Invalid list scope")
        except (ValueError,TypeError,KeyError):raise HTTPException(502,"Invalid follow-up list.")
        response.headers["Cache-Control"]="no-store"
        return {"quote_ids":quotes,"followups":rows}

    @app.post(PATH+"/schedule",summary="Schedule Manual Follow-up")
    async def schedule(payload:ScheduleRequest,response:Response,_user=Depends(get_current_user)):
        data=await upstream({"action":"schedule",**DUMMY,"target":str(payload.quotationId),"scheduledAt":payload.scheduledAt,"channel":payload.channel})
        try:
            row=confirmation(data,("scheduled","already_scheduled"))
            if row["quotation_id"]!=str(payload.quotationId) or row["channel"]!=payload.channel or instant(row["scheduled_at"])!=instant(payload.scheduledAt) or (data["status"]=="scheduled" and row["status"]!="pending"):raise ValueError("Unconfirmed schedule")
        except (ValueError,TypeError,KeyError):raise HTTPException(502,"Follow-up schedule was not confirmed. Reload records.")
        response.headers["Cache-Control"]="no-store"
        return {"status":data["status"],"followup":row}

    @app.post(PATH+"/resolve",summary="Complete or Cancel Manual Follow-up")
    async def resolve(payload:ResolveRequest,response:Response,_user=Depends(get_current_user)):
        data=await upstream({"action":"resolve",**DUMMY,"target":str(payload.followupId),"outcome":payload.outcome})
        try:
            row=confirmation(data,("resolved","already_resolved"))
            if row["id"]!=str(payload.followupId) or row["status"]!=payload.outcome:raise ValueError("Unconfirmed resolution")
        except (ValueError,TypeError,KeyError):raise HTTPException(502,"Follow-up resolution was not confirmed. Reload records.")
        response.headers["Cache-Control"]="no-store"
        return {"status":data["status"],"followup":row}
