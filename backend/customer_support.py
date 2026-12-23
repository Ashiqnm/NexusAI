"""Authenticated demo support workspace; no order changes or automated messages."""
import base64
import json
import os
import re
from datetime import datetime, date
from pathlib import Path
from typing import Literal
from uuid import UUID
import httpx
from dotenv import dotenv_values
from fastapi import Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, field_validator

ORDERS_URL = "http://127.0.0.1:5678/webhook/nexusai-support-orders"
TICKETS_URL = "http://127.0.0.1:5678/webhook/nexusai-support-tickets"
ORDER_STATUSES = ("confirmed","processing","shipped","delivered","cancelled")
TICKET_STATUSES = ("open","in_progress","escalated","resolved","closed")
CATEGORIES = ("delivery","damaged_product","return","refund","billing","product_issue","other")
PRIORITIES = ("low","medium","high","urgent")

class CreateTicket(BaseModel):
    model_config = ConfigDict(extra="forbid")
    requestId: UUID
    orderId: UUID
    category: Literal["delivery","damaged_product","return","refund","billing","product_issue","other"]
    priority: Literal["low","medium","high","urgent"]
    description: str = Field(min_length=1,max_length=4000,strict=True)
    @field_validator("requestId")
    @classmethod
    def uuid4(cls,v):
        if v.version!=4:
            raise ValueError("Request ID must be UUID v4")
        return v
    @field_validator("description")
    @classmethod
    def clean(cls,v):
        v=v.strip()
        if not v or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]",v):
            raise ValueError("Enter a valid description")
        return v

def uid(v):
    if not isinstance(v,str):raise ValueError("Invalid ID")
    return str(UUID(v))

def string(v, maximum, nullable=False):
    if v is None and nullable:return None
    if not isinstance(v,str) or not v.strip() or len(v)>maximum:raise ValueError("Invalid text")
    return v

def timestamp(v, nullable=False):
    if v is None and nullable:return None
    v=string(v,64)
    if datetime.fromisoformat(v.replace("Z","+00:00")).tzinfo is None:raise ValueError("Invalid timestamp")
    return v

def calendar_date(v):
    if v is None:return None
    if not isinstance(v,str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}",v):raise ValueError("Invalid date")
    date.fromisoformat(v)
    return v

def parse_orders(rows):
    if not isinstance(rows,list):raise ValueError("Invalid orders")
    out=[]
    for r in rows:
        if r["status"] not in ORDER_STATUSES or not isinstance(r["items"],list):raise ValueError("Invalid order")
        items=[]
        for i in r["items"]:
            n=i["quantity"]
            if type(n) is not int or not 1<=n<=10000:raise ValueError("Invalid quantity")
            items.append({"product_id":uid(i["product_id"]),"sku":string(i["sku"],300),"name":string(i["name"],300),"quantity":n})
        if len({i["product_id"] for i in items})!=len(items):raise ValueError("Duplicate item")
        delivery=timestamp(r["delivered_at"],True)
        ordered=timestamp(r["ordered_at"])
        if delivery is not None and datetime.fromisoformat(delivery.replace("Z","+00:00"))<datetime.fromisoformat(ordered.replace("Z","+00:00")):raise ValueError("Invalid delivery")
        out.append({"id":uid(r["id"]),"order_number":string(r["order_number"],60),"status":r["status"],
                    "ordered_at":ordered,"tracking_number":string(r["tracking_number"],300,True),
                    "estimated_delivery":calendar_date(r["estimated_delivery"]),"delivered_at":delivery,
                    "customer_id":uid(r["customer_id"]),"customer_name":string(r["customer_name"],300),
                    "company_name":string(r["company_name"],300,True),"items":items})
    if len({r["id"] for r in out})!=len(out) or len({r["order_number"] for r in out})!=len(out):raise ValueError("Duplicate order")
    return out

def parse_ticket(r):
    if r["category"] not in CATEGORIES or r["priority"] not in PRIORITIES or r["status"] not in TICKET_STATUSES:raise ValueError("Invalid ticket")
    return {"id":uid(r["id"]),"order_id":uid(r["order_id"]),"customer_id":uid(r["customer_id"]),
            "category":r["category"],"priority":r["priority"],"description":string(r["description"],4000),
            "status":r["status"],"created_at":timestamp(r["created_at"])}

def parse_tickets(rows):
    if not isinstance(rows,list):raise ValueError("Invalid tickets")
    tickets=[parse_ticket(r) for r in rows]
    if len({r["id"] for r in tickets})!=len(tickets):raise ValueError("Duplicate ticket")
    return tickets

async def upstream(url,payload=None):
    secret=os.getenv("N8N_WEBHOOK_SECRET") or dotenv_values(Path(__file__).with_name(".env")).get("N8N_WEBHOOK_SECRET")
    if not secret:raise HTTPException(503,"Support workflow is not configured.")
    try:
        async with httpx.AsyncClient(timeout=35,follow_redirects=False,trust_env=False) as client:
            headers={"X-NexusAI-Key":secret}
            if payload is None:
                result=await client.get(url,headers=headers)
            else:
                data=base64.b64encode(json.dumps(payload,ensure_ascii=False,separators=(",",":")).encode()).decode()
                result=await client.post(url,headers=headers,json={"payload64":data})
            result.raise_for_status()
            data=result.json()
            if not isinstance(data,dict):raise ValueError("Invalid response")
            return data
    except httpx.TimeoutException:raise HTTPException(504,"Support request not confirmed. Reload records.") from None
    except (httpx.HTTPError,ValueError):raise HTTPException(502,"Support workflow unavailable or invalid.") from None

def register_customer_support(app,get_current_user):
    @app.get("/support/orders")
    async def orders(response:Response,_user=Depends(get_current_user)):
        data=await upstream(ORDERS_URL)
        try:
            if data["status"]!="listed":raise ValueError("Invalid order list")
            records=parse_orders(data["orders"])
        except (ValueError,TypeError,KeyError,AttributeError):raise HTTPException(502,"Order data invalid.") from None
        response.headers["Cache-Control"]="no-store"
        return {"orders":records}

    @app.get("/support/tickets")
    async def tickets(response:Response,_user=Depends(get_current_user)):
        data=await upstream(TICKETS_URL,{"action":"list"})
        try:
            if data["status"]!="listed":raise ValueError("Invalid ticket list")
            records=parse_tickets(data["tickets"])
        except (ValueError,TypeError,KeyError,AttributeError):raise HTTPException(502,"Ticket data invalid.") from None
        response.headers["Cache-Control"]="no-store"
        return {"tickets":records}

    @app.post("/support/tickets")
    async def create(payload:CreateTicket,response:Response,_user=Depends(get_current_user)):
        data=await upstream(TICKETS_URL,{"action":"create","request_id":str(payload.requestId),"order_id":str(payload.orderId),
                                      "category":payload.category,"priority":payload.priority,"description":payload.description})
        if data.get("status")=="conflict":raise HTTPException(409,"Order unavailable or request already used differently. Reload tickets.")
        try:
            if data["status"] not in ("created","already_created"):raise ValueError("Unconfirmed status")
            ticket=parse_ticket(data["ticket"])
            if uid(data["ticket"]["request_key"])!=str(payload.requestId) or ticket["order_id"]!=str(payload.orderId) or ticket["category"]!=payload.category or ticket["priority"]!=payload.priority or ticket["description"]!=payload.description:
                raise ValueError("Ticket mismatch")
            if data["status"]=="created" and ticket["status"]!="open":raise ValueError("Unexpected status")
        except (ValueError,TypeError,KeyError,AttributeError):raise HTTPException(502,"Ticket creation not confirmed. Reload records.") from None
        response.headers["Cache-Control"]="no-store"
        return {"status":data["status"],"ticket":ticket}
