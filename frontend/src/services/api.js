import {parseSupervisor} from '../utils/supervisor'
import {parseBusinessInsights} from '../utils/businessInsights'
import {parseLifecycle,parseTransition} from '../utils/ticketLifecycle'
/**
 * Backend API client. Supabase authentication is handled in supabase.js.
 *
 * The browser calls relative URLs under /api. In development the Vite proxy
 * (see vite.config.js) forwards them to FastAPI and removes the "/api" prefix:
 *
 *   GET  /api/health  ->  GET  http://127.0.0.1:8000/health
 *   POST /api/chat    ->  POST http://127.0.0.1:8000/chat
 *
 * User access tokens are sent only to the relative FastAPI routes below.
 * n8n secrets, database passwords and model API keys stay on the backend.
 *
 * Nothing here retries automatically: a repeated AI request can cost tokens
 * or repeat a business action.
 */
import {
  BACKEND_DISPLAY_URL,
  CHAT_TIMEOUT_MS,
  HEALTH_TIMEOUT_MS,
  MAX_MESSAGE_CHARS,
  MAX_SESSION_ID_CHARS,
} from '../config/constants'
import { countChars } from '../utils/validation'
import { supabase } from './supabase'
import { parseDashboard } from '../utils/dashboard'
import { parseCatalog } from '../utils/sales'
import { parseCRM } from '../utils/crm'
import { parseCreatedCustomer } from '../utils/customerCreate'
import { parseCreatedLead } from '../utils/leadCreate'
import { parseCreatedQuote } from '../utils/quoteCreate'
import { parseDecisionList, parseDecisionConfirmation } from '../utils/quoteDecision'
import { parseFollowupList, parseScheduleConfirmation, parseResolveConfirmation } from '../utils/followupManagement'

import { parseKnowledgeList, parseIndexResult, parseKnowledgeSearch, parseKnowledgeAnswer } from '../utils/knowledgeBase'

import { parseOrders, parseTickets, parseCreatedTicket } from '../utils/customerSupport'

const API_BASE = '/api'

/**
 * Every failure becomes an ApiError with:
 *   kind        - machine-readable category (the UI can branch on it)
 *   userMessage - a friendly sentence that is safe to show on screen
 *   status      - HTTP status when there was one
 */
export class ApiError extends Error {
  constructor(kind, userMessage, { status } = {}) {
    super(userMessage)
    this.name = 'ApiError'
    this.kind = kind
    this.userMessage = userMessage
    this.status = status
  }
}

/** Pull short, safe messages out of a FastAPI 422 body. Never returns raw dumps. */
function summariseValidationDetail(detail) {
  if (!Array.isArray(detail)) return ''
  const parts = detail
    .slice(0, 3)
    .map((item) => {
      const field = Array.isArray(item?.loc) ? String(item.loc[item.loc.length - 1]) : ''
      const msg = typeof item?.msg === 'string' ? item.msg.slice(0, 120) : ''
      return msg ? (field ? `${field}: ${msg}` : msg) : ''
    })
    .filter(Boolean)
  return parts.join('; ')
}

/** Turn a non-2xx HTTP response into a friendly ApiError. */
async function errorFromResponse(response) {
  const { status } = response

  // Our own proxy marker: the Vite proxy could not reach FastAPI at all.
  if (response.headers.get('X-NexusAI-Proxy-Error') === 'backend-unreachable') {
    return new ApiError(
      'backend_unreachable',
      `Can't reach the NexusAI backend. Make sure the FastAPI server is running at ${BACKEND_DISPLAY_URL}, then try again.`,
      { status },
    )
  }

  // Read the body only to extract SAFE hints. The raw body is never shown to
  // the user, because server errors can contain internal details.
  let detail
  try {
    const text = await response.text()
    detail = JSON.parse(text)?.detail
    if (import.meta.env.DEV) {
      console.warn(`[NexusAI] HTTP ${status} from backend`)
    }
  } catch {
    // Body was empty or not JSON; that's fine.
  }

  switch (status) {
    case 401:
      return new ApiError('auth_required', 'Please sign in to NexusAI again.', { status })
    case 403:
      return new ApiError('forbidden', 'This account is not authorized to access NexusAI.', { status })
    case 400:
    case 422: {
      const hint = summariseValidationDetail(detail)
      return new ApiError(
        'validation',
        `The backend rejected this message as invalid${hint ? ` (${hint})` : ''}. Check the text and try again.`,
        { status },
      )
    }
    case 404:
      return new ApiError(
        'not_found',
        'The backend endpoint was not found (404). Check that the backend exposes this route and that the Vite proxy is configured.',
        { status },
      )
    case 429:
      return new ApiError(
        'rate_limited',
        'Too many requests right now. Please wait a moment before sending another message.',
        { status },
      )
    case 500:
      return new ApiError(
        'server',
        'The backend ran into an internal error while handling your message. Try again in a moment. If it keeps happening, check the FastAPI terminal for details.',
        { status },
      )
    case 502:
      return new ApiError(
        'bad_gateway',
        'The backend could not get a valid answer from the AI workflow (502 Bad Gateway). This usually means the n8n service did not respond properly. Check that n8n is running and the Supervisor workflow is published.',
        { status },
      )
    case 503:
      return new ApiError(
        'unavailable',
        'The service is temporarily unavailable (503). Wait a moment and try again.',
        { status },
      )
    case 504:
      return new ApiError(
        'gateway_timeout',
        'The AI workflow took too long to respond (504 Gateway Timeout). The request may or may not have finished on the server, so check before repeating an action. A simpler question can also help.',
        { status },
      )
    default:
      return new ApiError(
        'unknown',
        `The backend returned an unexpected response (HTTP ${status}). Please try again.`,
        { status },
      )
  }
}

/**
 * Low-level request helper: JSON in, JSON out, with a timeout and optional
 * external cancellation (AbortSignal).
 */
async function request(path, { method = 'GET', body, timeoutMs, signal, accessToken, cache } = {}) {
  const controller = new AbortController()
  let timedOut = false

  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  // If the caller aborts (e.g. "New conversation" clicked), cancel the fetch.
  const onExternalAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', onExternalAbort, { once: true })
  }

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      ...(cache ? { cache } : {}),
      headers: {
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })

    if (!response.ok) throw await errorFromResponse(response)

    try {
      return await response.json()
    } catch (parseError) {
      // If we were aborted while reading the body, let the outer catch classify it.
      if (controller.signal.aborted) throw parseError
      throw new ApiError(
        'malformed',
        'The backend sent a response that could not be read. Please try again.',
        { status: response.status },
      )
    }
  } catch (err) {
    if (err instanceof ApiError) throw err

    if (timedOut) {
      const seconds = Math.round(timeoutMs / 1000)
      throw new ApiError(
        'timeout',
        `No reply arrived within ${seconds} seconds, so NexusAI stopped waiting. The backend may still be working on it, so check before resending to avoid repeating an action.`,
      )
    }
    if (controller.signal.aborted) {
      throw new ApiError('aborted', 'Request cancelled.')
    }
    // fetch() rejects with a TypeError when the network layer fails.
    throw new ApiError(
      'network',
      'Network error: the request did not reach the server. Check that the dev server and backend are running, then try again.',
    )
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onExternalAbort)
  }
}

/**
 * GET /api/health -> FastAPI GET /health
 * Expected body: { "project": "NexusAI", "status": "running" }
 *
 * Success only proves the FastAPI process answered. It says nothing about
 * n8n, Supabase, Groq, Gemini or Ollama.
 */
export async function checkHealth({ signal } = {}) {
  const data = await request('/health', { timeoutMs: HEALTH_TIMEOUT_MS, signal })

  if (!data || typeof data !== 'object' || data.status !== 'running') {
    throw new ApiError(
      'malformed',
      'The health check returned an unexpected response. Is the Vite proxy pointing at the NexusAI backend?',
    )
  }
  return { project: data.project, status: data.status }
}

/** FastAPI validates the access token and allowed user. No AI is called. */
export async function verifyProfile(accessToken, { signal } = {}) {
  if (!accessToken) {
    throw new ApiError('auth_required', 'Please sign in to NexusAI again.')
  }
  const data = await request('/me', { accessToken, signal, timeoutMs: 20000 })
  if (data?.status !== 'authenticated' || typeof data.userId !== 'string') {
    throw new ApiError('malformed', 'The backend could not verify your account.')
  }
  return { userId: data.userId, email: data.email }
}

async function currentAccessToken() {
  if (!supabase) throw new ApiError('auth_required', 'Authentication is not configured.')
  try {
    // The SDK refreshes the token when necessary. The backend, not getSession,
    // verifies authenticity and authorization for every request.
    const { data, error } = await supabase.auth.getSession()
    if (error || !data.session?.access_token) {
      throw new ApiError('auth_required', 'Your login has expired. Please sign in again.')
    }
    return data.session.access_token
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('auth_required', 'Unable to check your login. Please sign in again.')
  }
}

/**
 * POST /api/chat -> FastAPI POST /chat
 * Request : { chatInput: string (1-2000), sessionId: string (1-128) }
 * Response: { status: "success", sessionId: string, output: string (Markdown) }
 */
export async function sendChat({ chatInput, sessionId, signal } = {}) {
  // Defence in depth: the UI already validates, but this function is the last
  // gate before the network, so it checks too.
  const inputLength = typeof chatInput === 'string' ? countChars(chatInput) : 0
  if (inputLength < 1 || inputLength > MAX_MESSAGE_CHARS) {
    throw new ApiError(
      'validation',
      `Messages must be between 1 and ${MAX_MESSAGE_CHARS.toLocaleString()} characters.`,
    )
  }
  if (typeof sessionId !== 'string' || sessionId.length < 1 || sessionId.length > MAX_SESSION_ID_CHARS) {
    throw new ApiError('validation', 'The conversation session is invalid. Start a new conversation.')
  }

  const accessToken = await currentAccessToken()
  if (signal?.aborted) throw new ApiError('aborted', 'Request cancelled.')
  const data = await request('/chat', {
    accessToken,
    method: 'POST',
    body: { chatInput, sessionId },
    timeoutMs: CHAT_TIMEOUT_MS,
    signal,
  })

  // Validate the shape instead of trusting it. Only documented fields are used.
  const looksValid =
    data &&
    typeof data === 'object' &&
    typeof data.output === 'string' &&
    data.output.trim().length > 0 &&
    data.status === 'success' &&
    data.sessionId === sessionId

  if (!looksValid) {
    throw new ApiError(
      'malformed',
      'The backend replied, but the answer was empty or in an unexpected format. Please try again.',
    )
  }

  return { output: data.output, sessionId: data.sessionId }
}

/**
 * GET /api/dashboard. The FastAPI endpoint revalidates the current user.
 * No browser-side n8n credentials or AI calls.
 */
export async function getDashboard({ signal } = {}) {
  const accessToken = await currentAccessToken()
  if (signal?.aborted) throw new ApiError('aborted', 'Request cancelled.')
  let data
  try {
    data = await request('/dashboard', {
      accessToken, signal, timeoutMs: 50000, cache: 'no-store',
    })
  } catch (error) {
    const messages = {
      timeout: 'The dashboard did not respond in time. Try refreshing.',
      gateway_timeout: 'The dashboard request timed out. Try refreshing.',
      bad_gateway: 'The dashboard workflow returned an invalid response. Check that n8n is running and the Dashboard API workflow is published.',
      server: 'Unable to load dashboard metrics. Check the FastAPI terminal and dashboard configuration.',
      unavailable: 'The dashboard service is unavailable. Try again shortly.',
    }
    if (messages[error.kind]) throw new ApiError(error.kind, messages[error.kind], { status: error.status })
    throw error
  }
  try {
    return parseDashboard(data)
  } catch {
    throw new ApiError('malformed', 'The dashboard returned unexpected metrics. No estimated data will be displayed.')
  }
}


/** GET /api/sales/catalog. Only the verified user's access token goes to FastAPI. */
export async function getSalesCatalog({ signal } = {}) {
  const accessToken = await currentAccessToken()
  if (signal?.aborted) throw new ApiError('aborted', 'Request cancelled.')
  let data
  try {
    data = await request('/sales/catalog', {
      accessToken, signal, timeoutMs: 50000, cache: 'no-store',
    })
  } catch (error) {
    const messages = {
      timeout: 'The sales catalog did not respond in time. Try refreshing.',
      gateway_timeout: 'The sales catalog request timed out. Try refreshing.',
      bad_gateway: 'The sales API workflow returned an invalid response. Check that n8n is running and the Sales API workflow is published.',
      server: 'Unable to load the catalog. Check the FastAPI terminal and sales configuration.',
      unavailable: 'The sales service is unavailable. Try again shortly.',
    }
    if (messages[error.kind]) throw new ApiError(error.kind, messages[error.kind], { status: error.status })
    throw error
  }
  try {
    return parseCatalog(data)
  } catch {
    throw new ApiError('malformed', 'The sales API returned unexpected product data. No estimated data will be displayed.')
  }
}

/** Read-only CRM snapshot. The backend checks the current user's authorization. */
export async function getCRM({ signal } = {}) {
  const accessToken = await currentAccessToken()
  if (signal?.aborted) throw new ApiError('aborted', 'Request cancelled.')
  let data
  try {
    data = await request('/sales/crm', {
      accessToken, signal, timeoutMs: 50000, cache: 'no-store',
    })
  } catch (error) {
    const messages = {
      timeout: 'The CRM did not respond in time. Try refreshing.',
      gateway_timeout: 'The CRM request timed out. Try refreshing.',
      bad_gateway: 'The CRM workflow returned an invalid response. Check that n8n is running and the CRM API workflow is published.',
      server: 'Unable to load CRM records. Check the FastAPI terminal and CRM configuration.',
      unavailable: 'The CRM service is unavailable. Try again shortly.',
    }
    if (messages[error.kind]) throw new ApiError(error.kind, messages[error.kind], { status: error.status })
    throw error
  }
  try {
    return parseCRM(data)
  } catch {
    throw new ApiError('malformed', 'The CRM returned unexpected records. No estimated records will be displayed.')
  }
}

/** Create one customer through the verified-user FastAPI route. No automatic retries. */
export async function createCustomer(payload, {signal} = {}) {
  const accessToken = await currentAccessToken()
  if (signal?.aborted) throw new ApiError('aborted', 'Request cancelled.')
  let data
  try {
    data = await request('/sales/customers', {
      method:'POST', body:payload, accessToken, signal, timeoutMs:50000, cache:'no-store',
    })
  } catch (error) {
    if (error.status === 409) throw new ApiError('conflict',
      'The request ID could not be confirmed. Refresh the customer list and retry the same request if needed.', {status:409})
    const messages = {
      timeout:'Customer creation timed out. The database may already have saved the record.',
      gateway_timeout:'The workflow timed out. The customer may already have been saved.',
      bad_gateway:'The customer creation workflow failed or returned an invalid response.',
      server:'Customer creation could not be confirmed. Check the backend terminal.',
      unavailable:'Customer creation is not configured or is temporarily unavailable.',
      validation:'The backend rejected the customer details. Check the form and API configuration.',
      not_found:'Customer creation endpoint was not found. Restart the updated FastAPI backend.',
      network:'The network request failed. The customer may already have been saved.',
    }
    if (messages[error.kind]) throw new ApiError(error.kind, messages[error.kind], {status:error.status})
    throw error
  }
  try {
    return parseCreatedCustomer(data, payload)
  } catch {
    throw new ApiError('malformed', 'The backend response did not confirm this customer. The record may already exist.')
  }
}

/** Create one lead through the verified-user FastAPI route. No automatic retries. */
export async function createLead(payload, {signal} = {}) {
  const accessToken = await currentAccessToken()
  if (signal?.aborted) throw new ApiError('aborted', 'Request cancelled.')
  let data
  try {
    data = await request('/sales/leads', {
      method:'POST', body:payload, accessToken, signal, timeoutMs:50000, cache:'no-store',
    })
  } catch (error) {
    if (error.status === 409) throw new ApiError('conflict',
      'The request ID could not be confirmed. Refresh the lead list and retry the same request if needed.', {status:409})
    const messages = {
      timeout:'Lead creation timed out. The database may already have saved the record.',
      gateway_timeout:'The workflow timed out. The lead may already have been saved.',
      bad_gateway:'The lead creation workflow failed or returned an invalid response.',
      server:'Lead creation could not be confirmed. Check the backend terminal.',
      unavailable:'Lead creation is not configured or is temporarily unavailable.',
      validation:'The backend rejected the lead details. Check the form and API configuration.',
      not_found:'Lead creation endpoint was not found. Restart the updated FastAPI backend.',
      network:'The network request failed. The lead may already have been saved.',
    }
    if (messages[error.kind]) throw new ApiError(error.kind, messages[error.kind], {status:error.status})
    throw error
  }
  try {
    return parseCreatedLead(data, payload)
  } catch {
    throw new ApiError('malformed', 'The backend response did not confirm this lead. The record may already exist.')
  }
}

/** Create one quotation through the verified-user FastAPI route. No automatic retries. */
export async function createQuote(payload, {signal} = {}) {
  const accessToken = await currentAccessToken()
  if (signal?.aborted) throw new ApiError('aborted', 'Request cancelled.')
  let data
  try {
    data = await request('/sales/quotations', {
      method:'POST', body:payload, accessToken, signal, timeoutMs:50000, cache:'no-store',
    })
  } catch (error) {
    if (error.status === 409) throw new ApiError('conflict',
      'The request ID could not be confirmed. Refresh the quotation list and retry the same request if needed.', {status:409})
    const messages = {
      timeout:'Quotation creation timed out. The database may already have saved the record.',
      gateway_timeout:'The workflow timed out. The quotation may already have been saved.',
      bad_gateway:'The quotation creation workflow failed or returned an invalid response.',
      server:'Quotation creation could not be confirmed. Check the backend terminal.',
      unavailable:'Quotation creation is not configured or is temporarily unavailable.',
      validation:'The backend rejected the quotation details. Check the form and API configuration.',
      not_found:'Quotation creation endpoint was not found. Restart the updated FastAPI backend.',
      network:'The network request failed. The quotation may already have been saved.',
    }
    if (messages[error.kind]) throw new ApiError(error.kind, messages[error.kind], {status:error.status})
    throw error
  }
  try {
    return parseCreatedQuote(data, payload)
  } catch {
    throw new ApiError('malformed', 'The backend response did not confirm this quotation. The record may already exist.')
  }
}

/** Decisions bypass the AI model; never retry a write automatically. */
export async function getQuotationDecisions({signal} = {}) {
  const accessToken = await currentAccessToken()
  if (signal?.aborted) throw new ApiError('aborted', 'Request cancelled.')
  const data = await request('/sales/quotation-decisions', {accessToken, signal, timeoutMs:50000, cache:'no-store'})
  try { return parseDecisionList(data) }
  catch { throw new ApiError('malformed','The decision history could not be verified.') }
}
export async function decideQuotation(payload) {
  const accessToken = await currentAccessToken()
  const data = await request('/sales/quotation-decisions', {
    accessToken, method:'POST', body:payload, timeoutMs:50000, cache:'no-store',
  })
  try { return parseDecisionConfirmation(data,payload) }
  catch { throw new ApiError('malformed','The decision could not be confirmed.') }
}

/** Manual follow-up tasks. Never sends messages or retries writes automatically. */
export async function getFollowupManagement({signal}={}) {
  const accessToken=await currentAccessToken()
  if(signal?.aborted)throw new ApiError('aborted','Request cancelled.')
  const data=await request('/sales/followup-management',{accessToken,signal,timeoutMs:50000,cache:'no-store'})
  try{return parseFollowupList(data)}
  catch{throw new ApiError('malformed','The follow-up records could not be verified.')}
}
export async function scheduleFollowup(payload) {
  const accessToken=await currentAccessToken()
  const data=await request('/sales/followup-management/schedule',{accessToken,method:'POST',body:payload,timeoutMs:50000,cache:'no-store'})
  try{return parseScheduleConfirmation(data,payload)}
  catch{throw new ApiError('malformed','The follow-up schedule could not be confirmed.')}
}
export async function resolveFollowup(payload) {
  const accessToken=await currentAccessToken()
  const data=await request('/sales/followup-management/resolve',{accessToken,method:'POST',body:payload,timeoutMs:50000,cache:'no-store'})
  try{return parseResolveConfirmation(data,payload)}
  catch{throw new ApiError('malformed','The follow-up resolution could not be confirmed.')}
}

export async function getKnowledgeDocuments({signal}={}) {
  const accessToken=await currentAccessToken()
  return parseKnowledgeList(await request('/knowledge/documents',{accessToken,signal,timeoutMs:50000,cache:'no-store'}))
}
export async function uploadKnowledgeDocument(payload) {
  const accessToken=await currentAccessToken()
  return parseIndexResult(await request('/knowledge/documents',{accessToken,method:'POST',body:payload,timeoutMs:180000,cache:'no-store'}))
}
export async function searchKnowledge(question,{signal}={}) {
  const accessToken=await currentAccessToken()
  return parseKnowledgeSearch(await request('/knowledge/search',{accessToken,method:'POST',body:{question},signal,timeoutMs:90000,cache:'no-store'}))
}

export async function askKnowledge(question,{signal}={}) {
  const accessToken=await currentAccessToken()
  const data=await request('/knowledge/answer',{accessToken,method:'POST',body:{question},signal,timeoutMs:220000,cache:'no-store'})
  try{return parseKnowledgeAnswer(data)}
  catch{throw new ApiError('malformed','The knowledge answer could not be verified.')}
}

export async function getSupportOrders({signal}={}) {
  const accessToken=await currentAccessToken()
  return parseOrders(await request('/support/orders',{accessToken,signal,timeoutMs:50000,cache:'no-store'}))
}
export async function getSupportTickets({signal}={}) {
  const accessToken=await currentAccessToken()
  return parseTickets(await request('/support/tickets',{accessToken,signal,timeoutMs:50000,cache:'no-store'}))
}
export async function createSupportTicket(payload) {
  const accessToken=await currentAccessToken()
  const data=await request('/support/tickets',{accessToken,method:'POST',body:payload,timeoutMs:50000,cache:'no-store'})
  try{return parseCreatedTicket(data,payload)}
  catch{throw new ApiError('malformed','Ticket creation could not be confirmed.')}
}

export async function getTicketLifecycle({signal}={}) {
  const accessToken=await currentAccessToken()
  return parseLifecycle(await request('/support/ticket-lifecycle',{accessToken,signal,timeoutMs:50000,cache:'no-store'}))
}
export async function changeTicketStatus(payload) {
  const accessToken=await currentAccessToken()
  const data=await request('/support/ticket-lifecycle',{accessToken,method:'POST',body:payload,timeoutMs:50000,cache:'no-store'})
  try{return parseTransition(data,payload)}
  catch{throw new ApiError('malformed','Ticket status change could not be confirmed.')}
}

/** Read-only local-model prioritization over a verified server-side dashboard snapshot. */
export async function getBusinessInsights(focus,{signal}={}) {
  const accessToken=await currentAccessToken()
  const data=await request('/business/insights',{accessToken,method:'POST',body:{focus},signal,timeoutMs:210000,cache:'no-store'})
  try{return parseBusinessInsights(data,focus)}
  catch{throw new ApiError('malformed','Business insights could not be verified.')}
}

export async function askSupervisor(question,{signal}={}) {
  const accessToken=await currentAccessToken()
  const data=await request('/supervisor/query',{accessToken,method:'POST',body:{question},signal,timeoutMs:275000,cache:'no-store'})
  try{return parseSupervisor(data)}
  catch{throw new ApiError('malformed','Supervisor response could not be verified.')}
}
