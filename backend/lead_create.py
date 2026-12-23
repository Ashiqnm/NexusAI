"""Development CRM lead creation, using the existing FastAPI auth dependency."""
import os
import re
from pathlib import Path
from uuid import UUID

import httpx
from dotenv import dotenv_values
from fastapi import Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, UUID4, field_validator

WEBHOOK = "http://localhost:5678/webhook/nexusai-leads-create"
BUDGET_RE = re.compile(r"[0-9]{1,12}(?:\.[0-9]{1,2})?\Z")


def normalize_budget(value: str | None) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str) or not BUDGET_RE.fullmatch(value):
        raise ValueError("Budget must be a nonnegative decimal with at most 12 integer and 2 decimal digits.")
    whole, _, cents = value.partition(".")
    return f"{int(whole)}.{cents.ljust(2, '0')}"


class LeadCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    requestId: UUID4
    customerId: UUID
    sku: str = Field(strict=True, min_length=1, max_length=100)
    quantity: int = Field(strict=True, ge=1, le=10000)
    budget: str | None = Field(default=None, strict=True, max_length=15)

    @field_validator("sku")
    @classmethod
    def sku_valid(cls, value):
        if not value.strip() or value.strip() != value or any(ord(c) < 32 for c in value):
            raise ValueError("Choose a valid product SKU.")
        return value

    @field_validator("budget")
    @classmethod
    def budget_valid(cls, value):
        return normalize_budget(value)

    def webhook_payload(self):
        return self.model_dump(mode="json")


def validate_confirmation(data, expected):
    if not isinstance(data, dict):
        raise ValueError("Invalid confirmation")
    status = data.get("status")
    if status not in ("created", "already_created"):
        raise ValueError("Unconfirmed result")
    lead = data.get("lead")
    if not isinstance(lead, dict):
        raise ValueError("Invalid lead")
    if (lead.get("id") != expected["requestId"] or
        lead.get("customer_id") != expected["customerId"] or
        lead.get("sku") != expected["sku"] or
        type(lead.get("quantity")) is not int or
        lead["quantity"] != expected["quantity"] or
        "budget" not in lead or
        normalize_budget(lead["budget"]) != expected["budget"]):
        raise ValueError("Mismatched lead")
    return {"status": status, "lead": {
        "id": lead["id"], "customer_id": lead["customer_id"],
        "sku": lead["sku"], "quantity": lead["quantity"],
        "budget": expected["budget"]
    }}


def register_lead_create(app, get_current_user):
    @app.post("/sales/leads", status_code=201, summary="Create Sales Lead",
              responses={200: {"description": "Already created"}, 409: {"description": "Request conflict or unavailable selection"}})
    async def create_sales_lead(payload: LeadCreateRequest, response: Response,
                                _user=Depends(get_current_user)):
        secret = os.getenv("N8N_WEBHOOK_SECRET") or dotenv_values(Path(__file__).with_name(".env")).get("N8N_WEBHOOK_SECRET")
        if not secret:
            raise HTTPException(503, "Lead creation is not configured.")
        request = payload.webhook_payload()
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(35.0), follow_redirects=False, trust_env=False) as client:
                upstream = await client.post(WEBHOOK, headers={"X-NexusAI-Key": secret}, json=request)
            if upstream.status_code != 200:
                raise HTTPException(502, "Lead workflow returned an unexpected response.")
            data = upstream.json()
        except httpx.TimeoutException:
            raise HTTPException(504, "Lead creation could not be confirmed.")
        except (httpx.RequestError, ValueError):
            raise HTTPException(502, "Lead workflow could not be reached or returned invalid data.")
        if isinstance(data, dict) and data.get("status") in ("conflict", "unavailable"):
            raise HTTPException(409, "Lead request could not be confirmed. Check the selected customer, product and existing records.")
        try:
            result = validate_confirmation(data, request)
        except (ValueError, TypeError, KeyError):
            raise HTTPException(502, "Lead confirmation was invalid.")
        response.status_code = 201 if result["status"] == "created" else 200
        response.headers["Cache-Control"] = "no-store"
        return result
