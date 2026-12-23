
import os
from pathlib import Path
from uuid import uuid5, NAMESPACE_URL

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Depends
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from pydantic import BaseModel, Field, ConfigDict


# Load environment variables
load_dotenv(Path(__file__).with_name(".env"))

N8N_WEBHOOK_URL = os.getenv("N8N_WEBHOOK_URL")
N8N_WEBHOOK_SECRET = os.getenv("N8N_WEBHOOK_SECRET")

SUPABASE_URL = os.getenv("SUPABASE_URL", "").rstrip("/")
SUPABASE_PUBLISHABLE_KEY = os.getenv("SUPABASE_PUBLISHABLE_KEY")
NEXUS_ALLOWED_USER_ID = os.getenv("NEXUS_ALLOWED_USER_ID")


app = FastAPI(
    title="NexusAI API",
    version="1.1.0"
)

security = HTTPBearer(
    auto_error=False,
    bearerFormat="JWT"
)


# Request validation
class ChatRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    chatInput: str = Field(min_length=1, max_length=2000)
    sessionId: str = Field(min_length=1, max_length=128)


# Verify the user's access token
async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(security)
):

    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=401,
            detail="Please log in to NexusAI.",
            headers={"WWW-Authenticate": "Bearer"}
        )

    if not all([
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY,
        NEXUS_ALLOWED_USER_ID
    ]):
        raise HTTPException(
            status_code=500,
            detail="Authentication is not configured."
        )

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:

            response = await client.get(
                f"{SUPABASE_URL}/auth/v1/user",
                headers={
                    "apikey": SUPABASE_PUBLISHABLE_KEY,
                    "Authorization": f"Bearer {credentials.credentials}"
                }
            )

    except httpx.RequestError:
        raise HTTPException(
            status_code=503,
            detail="Authentication service is unavailable."
        )

    if response.status_code in (400, 401, 403, 404, 422):
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"}
        )

    if response.status_code != 200:
        raise HTTPException(
            status_code=503,
            detail="Authentication service is unavailable."
        )

    try:
        user = response.json()

    except ValueError:
        raise HTTPException(
            status_code=502,
            detail="Invalid authentication response."
        )

    if not isinstance(user, dict):
        raise HTTPException(
            status_code=502,
            detail="Invalid authentication response."
        )

    if (
        user.get("id") != NEXUS_ALLOWED_USER_ID
        or user.get("role") != "authenticated"
        or user.get("is_anonymous", False)
        or not user.get("email_confirmed_at")
    ):
        raise HTTPException(
            status_code=403,
            detail="You are not authorized to access NexusAI."
        )

    return user


# Public health check
@app.get("/health")
def health_check():

    return {
        "project": "NexusAI",
        "status": "running"
    }


# Protected user profile endpoint
@app.get("/me")
async def get_profile(
    user: dict = Depends(get_current_user)
):

    return {
        "status": "authenticated",
        "userId": user["id"],
        "email": user.get("email")
    }


# Protected chat endpoint
@app.post("/chat")
async def chat(
    request: ChatRequest,
    user: dict = Depends(get_current_user)
):

    if not N8N_WEBHOOK_URL or not N8N_WEBHOOK_SECRET:
        raise HTTPException(
            status_code=500,
            detail="Webhook configuration is missing."
        )

    # Bind AI memory sessions to the authenticated user
    secure_session_id = str(
        uuid5(
            NAMESPACE_URL,
            f"nexusai:{user['id']}:{request.sessionId}"
        )
    )

    payload = {
        "chatInput": request.chatInput,
        "sessionId": secure_session_id
    }

    try:
        async with httpx.AsyncClient(timeout=90.0) as client:

            response = await client.post(
                N8N_WEBHOOK_URL,
                json=payload,
                headers={
                    "X-NexusAI-Key": N8N_WEBHOOK_SECRET
                }
            )

        response.raise_for_status()

        data = response.json()

        if isinstance(data, list) and len(data) == 1:
            data = data[0]

        output = data.get("output") if isinstance(data, dict) else None

        if not isinstance(output, str) or not output.strip():
            raise HTTPException(
                status_code=502,
                detail="Invalid response from NexusAI agents."
            )

        return {
            "status": "success",
            "sessionId": request.sessionId,
            "output": output.strip()
        }

    except httpx.TimeoutException:
        raise HTTPException(
            status_code=504,
            detail="NexusAI agents took too long to respond."
        )

    except httpx.HTTPStatusError as error:

        if error.response.status_code in (401, 403):
            raise HTTPException(
                status_code=502,
                detail="NexusAI backend authentication failed."
            )

        raise HTTPException(
            status_code=502,
            detail="NexusAI workflow returned an error."
        )

    except httpx.RequestError:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to n8n."
        )

    except ValueError:
        raise HTTPException(
            status_code=502,
            detail="Invalid JSON response from n8n."
        )


# ------------------------------------------
# BUSINESS INTELLIGENCE DASHBOARD API
# ------------------------------------------

from fastapi.responses import JSONResponse

N8N_DASHBOARD_URL = os.getenv("N8N_DASHBOARD_URL")


@app.get(
    "/dashboard",
    dependencies=[Depends(get_current_user)]
)
async def get_dashboard():

    if not N8N_DASHBOARD_URL or not N8N_WEBHOOK_SECRET:
        raise HTTPException(
            status_code=500,
            detail="Dashboard service is not configured."
        )

    try:
        async with httpx.AsyncClient(
            timeout=30.0,
            trust_env=False
        ) as client:

            response = await client.get(
                N8N_DASHBOARD_URL,
                headers={
                    "X-NexusAI-Key": N8N_WEBHOOK_SECRET
                }
            )

        response.raise_for_status()
        data = response.json()

        metrics = (
            data.get("metrics")
            if isinstance(data, dict)
            else None
        )

        if not isinstance(metrics, dict):
            raise HTTPException(
                status_code=502,
                detail="Invalid dashboard response."
            )

        return JSONResponse(
            content={
                "status": "success",
                "metrics": metrics
            },
            headers={
                "Cache-Control": "no-store"
            }
        )

    except httpx.TimeoutException:
        raise HTTPException(
            status_code=504,
            detail="Dashboard request timed out."
        )

    except httpx.HTTPStatusError:
        raise HTTPException(
            status_code=502,
            detail="Dashboard workflow returned an error."
        )

    except httpx.RequestError:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to dashboard service."
        )

    except ValueError:
        raise HTTPException(
            status_code=502,
            detail="Invalid JSON response from dashboard."
        )


# ------------------------------------------
# SALES PRODUCT CATALOG API
# ------------------------------------------

N8N_SALES_URL = os.getenv("N8N_SALES_URL")


@app.get(
    "/sales/catalog",
    dependencies=[Depends(get_current_user)]
)
async def get_sales_catalog():

    if not N8N_SALES_URL or not N8N_WEBHOOK_SECRET:
        raise HTTPException(
            status_code=500,
            detail="Sales service is not configured."
        )

    try:
        async with httpx.AsyncClient(
            timeout=30.0,
            trust_env=False
        ) as client:

            response = await client.get(
                N8N_SALES_URL,
                headers={
                    "X-NexusAI-Key": N8N_WEBHOOK_SECRET
                }
            )

        response.raise_for_status()
        data = response.json()

        catalog = (
            data.get("catalog")
            if isinstance(data, dict)
            else None
        )

        if not isinstance(catalog, dict) or not isinstance(
            catalog.get("products"), list
        ):
            raise HTTPException(
                status_code=502,
                detail="Invalid sales catalog response."
            )

        return JSONResponse(
            content={
                "status": "success",
                "catalog": catalog
            },
            headers={
                "Cache-Control": "no-store"
            }
        )

    except httpx.TimeoutException:
        raise HTTPException(
            status_code=504,
            detail="Sales request timed out."
        )

    except httpx.HTTPStatusError:
        raise HTTPException(
            status_code=502,
            detail="Sales workflow returned an error."
        )

    except httpx.RequestError:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to sales service."
        )

    except ValueError:
        raise HTTPException(
            status_code=502,
            detail="Invalid JSON response from sales service."
        )


# ------------------------------------------
# CRM AND QUOTATION API
# ------------------------------------------

N8N_CRM_URL = os.getenv("N8N_CRM_URL")


@app.get(
    "/sales/crm",
    dependencies=[Depends(get_current_user)]
)
async def get_crm_snapshot():

    if not N8N_CRM_URL or not N8N_WEBHOOK_SECRET:
        raise HTTPException(
            status_code=500,
            detail="CRM service is not configured."
        )

    try:
        async with httpx.AsyncClient(
            timeout=30.0,
            trust_env=False
        ) as client:

            response = await client.get(
                N8N_CRM_URL,
                headers={
                    "X-NexusAI-Key": N8N_WEBHOOK_SECRET
                }
            )

        response.raise_for_status()
        data = response.json()

        crm = (
            data.get("crm")
            if isinstance(data, dict)
            else None
        )

        required_fields = [
            "customers",
            "leads",
            "quotations",
            "followups"
        ]

        if not isinstance(crm, dict) or not all(
            isinstance(crm.get(field), list)
            for field in required_fields
        ):
            raise HTTPException(
                status_code=502,
                detail="Invalid CRM response."
            )

        return JSONResponse(
            content={
                "status": "success",
                "crm": crm
            },
            headers={
                "Cache-Control": "no-store"
            }
        )

    except httpx.TimeoutException:
        raise HTTPException(
            status_code=504,
            detail="CRM request timed out."
        )

    except httpx.HTTPStatusError:
        raise HTTPException(
            status_code=502,
            detail="CRM workflow returned an error."
        )

    except httpx.RequestError:
        raise HTTPException(
            status_code=503,
            detail="Unable to connect to CRM service."
        )

    except ValueError:
        raise HTTPException(
            status_code=502,
            detail="Invalid JSON response from CRM."
        )
# Customer creation API
import os
import httpx
from fastapi import Depends, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, UUID4


class CustomerCreateRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True
    )

    requestId: UUID4
    fullName: str = Field(min_length=1, max_length=120)
    companyName: str | None = Field(default=None, max_length=160)


@app.post(
    "/sales/customers",
    dependencies=[Depends(get_current_user)]
)
async def create_customer(payload: CustomerCreateRequest):

    url = os.getenv("N8N_CUSTOMER_CREATE_URL")
    secret = os.getenv("N8N_WEBHOOK_SECRET")

    if not url or not secret:
        raise HTTPException(
            status_code=503,
            detail="Customer creation is not configured."
        )

    company = payload.companyName or None

    body = {
        "requestId": str(payload.requestId),
        "fullName": payload.fullName,
        "companyName": company
    }

    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            response = await client.post(
                url,
                json=body,
                headers={"X-NexusAI-Key": secret}
            )

    except httpx.TimeoutException:
        raise HTTPException(
            status_code=504,
            detail="Request timed out. Retry with the same request ID."
        )

    except httpx.RequestError:
        raise HTTPException(
            status_code=502,
            detail="Customer creation service unavailable."
        )

    if response.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail="Customer creation workflow failed."
        )

    try:
        data = response.json()
    except ValueError:
        raise HTTPException(
            status_code=502,
            detail="Invalid workflow response."
        )

    if not isinstance(data, dict):
        raise HTTPException(502, "Invalid workflow response.")

    status = data.get("status")

    if status == "conflict":
        raise HTTPException(409, "Customer request ID conflict.")

    customer = data.get("customer")

    expected = {
        "id": str(payload.requestId),
        "full_name": payload.fullName,
        "company_name": company
    }

    if (
        status not in ("created", "already_created")
        or customer != expected
    ):
        raise HTTPException(502, "Unexpected customer response.")

    return JSONResponse(
        status_code=201 if status == "created" else 200,
        content={"status": status, "customer": expected},
        headers={"Cache-Control": "no-store"}
    )

# NexusAI lead-create integration
try:
    from .lead_create import register_lead_create
except ImportError:
    from lead_create import register_lead_create
register_lead_create(app, get_current_user)


# NexusAI quote-create integration
try:
    from .quote_create import register_quote_create
except ImportError:
    from quote_create import register_quote_create
register_quote_create(app, get_current_user)


# NexusAI quote-decision integration
try:
    from .quote_decision import register_quote_decision
except ImportError:
    from quote_decision import register_quote_decision
register_quote_decision(app, get_current_user)


# NexusAI followup-management integration
try:
    from .followup_management import register_followup_management
except ImportError:
    from followup_management import register_followup_management
register_followup_management(app, get_current_user)


# NexusAI knowledge-base integration
try:
    from .knowledge_base import register_knowledge_base
except ImportError:
    from knowledge_base import register_knowledge_base
register_knowledge_base(app, get_current_user)


# NexusAI knowledge-answer integration
try:
    from .knowledge_answer import register_knowledge_answer
except ImportError:
    from knowledge_answer import register_knowledge_answer
register_knowledge_answer(app, get_current_user)


# NexusAI customer-support integration
try:
    from .customer_support import register_customer_support
except ImportError:
    from customer_support import register_customer_support
register_customer_support(app, get_current_user)


# NexusAI ticket-lifecycle integration
try:
    from .ticket_lifecycle import register_ticket_lifecycle
except ImportError:
    from ticket_lifecycle import register_ticket_lifecycle
register_ticket_lifecycle(app, get_current_user)


# NexusAI business-insights integration
try:
    from .business_insights import register_business_insights
except ImportError:
    from business_insights import register_business_insights
register_business_insights(app, get_current_user)


# NexusAI local supervisor integration
try:
    from .supervisor import register_supervisor
except ImportError:
    from supervisor import register_supervisor
register_supervisor(app, get_current_user)

