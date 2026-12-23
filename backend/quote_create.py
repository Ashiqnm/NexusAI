"""Authenticated CRM draft quotation endpoint; all totals are computed using decimal arithmetic."""
import os
import re
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from uuid import UUID

import httpx
from dotenv import dotenv_values
from fastapi import Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, UUID4, field_validator

WEBHOOK="http://localhost:5678/webhook/nexusai-quotations-create"
CENT=Decimal("0.01")
DECIMAL_RE=re.compile(r"[0-9]{1,12}(?:\.[0-9]{1,2})?\Z")

def decimal_text(value, maximum=None):
    if not isinstance(value,str) or not DECIMAL_RE.fullmatch(value):
        raise ValueError("Enter a nonnegative amount with at most two decimal places.")
    number=Decimal(value)
    if maximum is not None and number>maximum:
        raise ValueError(f"Amount cannot exceed {maximum}.")
    return f"{number:.2f}"

class QuoteCreateRequest(BaseModel):
    model_config=ConfigDict(extra="forbid")
    requestId: UUID4
    leadId: UUID
    quantity: int=Field(strict=True,ge=1,le=10000)
    unitPrice: str=Field(strict=True,max_length=15)
    discountPercent: str=Field(strict=True,max_length=15)
    gstPercent: str=Field(strict=True,max_length=15)

    @field_validator("unitPrice")
    @classmethod
    def valid_price(cls,v): return decimal_text(v,Decimal("100000"))

    @field_validator("discountPercent","gstPercent")
    @classmethod
    def valid_percent(cls,v): return decimal_text(v,Decimal("100"))

    def webhook_payload(self): return self.model_dump(mode="json")

def calculate_amounts(quantity,unit_price,discount_percent,gst_percent):
    base=Decimal(unit_price)*quantity
    discount=(base*Decimal(discount_percent)/100).quantize(CENT,rounding=ROUND_HALF_UP)
    subtotal=base-discount
    gst=(subtotal*Decimal(gst_percent)/100).quantize(CENT,rounding=ROUND_HALF_UP)
    return {k:f"{v:.2f}" for k,v in {"base_amount":base,"discount_amount":discount,"subtotal":subtotal,"gst_amount":gst,"final_total":subtotal+gst}.items()}

def validate_confirmation(data,expected):
    if not isinstance(data,dict) or data.get("status") not in ("created","already_created"):
        raise ValueError("Unconfirmed quotation")
    q=data.get("quotation")
    if not isinstance(q,dict) or q.get("id")!=expected["requestId"] or q.get("lead_id")!=expected["leadId"] or type(q.get("quantity")) is not int or q["quantity"]!=expected["quantity"] or q.get("status")!="draft":
        raise ValueError("Mismatched quotation")
    wanted={"unit_price":expected["unitPrice"],"discount_percent":expected["discountPercent"],"gst_percent":expected["gstPercent"]}
    wanted.update(calculate_amounts(expected["quantity"],expected["unitPrice"],expected["discountPercent"],expected["gstPercent"]))
    if any(decimal_text(q.get(k))!=v for k,v in wanted.items()):
        raise ValueError("Quotation amounts did not match the request")
    return {"status":data["status"],"quotation":{"id":q["id"],"lead_id":q["lead_id"],"quantity":q["quantity"],"status":"draft",**wanted}}

def register_quote_create(app,get_current_user):
    @app.post("/sales/quotations",status_code=201,summary="Create Draft Quotation",
              responses={200:{"description":"Already created"},409:{"description":"Conflict or changed lead/product price"}})
    async def create_sales_quotation(payload:QuoteCreateRequest,response:Response,_user=Depends(get_current_user)):
        secret=os.getenv("N8N_WEBHOOK_SECRET") or dotenv_values(Path(__file__).with_name(".env")).get("N8N_WEBHOOK_SECRET")
        if not secret: raise HTTPException(503,"Quotation creation is not configured.")
        request=payload.webhook_payload()
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(35.0),follow_redirects=False,trust_env=False) as client:
                upstream=await client.post(WEBHOOK,headers={"X-NexusAI-Key":secret},json=request)
            if upstream.status_code!=200: raise HTTPException(502,"Quotation workflow returned an unexpected response.")
            data=upstream.json()
        except httpx.TimeoutException:
            raise HTTPException(504,"Quotation creation could not be confirmed.")
        except (httpx.RequestError,ValueError):
            raise HTTPException(502,"Quotation workflow could not be reached or returned invalid data.")
        if isinstance(data,dict) and data.get("status") in ("conflict","unavailable"):
            raise HTTPException(409,"The request could not be confirmed. Check the quote list and refresh lead and price information before a new submission.")
        try:
            result=validate_confirmation(data,request)
        except (ValueError,TypeError,KeyError):
            raise HTTPException(502,"Quotation confirmation was invalid.")
        response.status_code=201 if result["status"]=="created" else 200
        response.headers["Cache-Control"]="no-store"
        return result
