/**
 * Shared constants and static content.
 *
 * Limits mirror the existing FastAPI backend:
 *   chatInput  -> 1 to 2000 characters
 *   sessionId  -> 1 to 128 characters
 * The backend is the real authority; the frontend repeats the checks only so
 * people get instant feedback and we avoid pointless requests.
 */
import {
  Tag,
  FileText,
  Package,
  ShoppingCart,
  BookOpen,
  Headset,
  ChartColumn,
  ChartPie,
} from 'lucide-react'

export const MAX_MESSAGE_CHARS = 2000
export const MAX_SESSION_ID_CHARS = 128

// Health check should be quick. Chat can legitimately take a while: the
// backend timeout is 90 s, so we wait slightly longer than that before giving
// up on our side, which lets the backend's own 504 arrive first.
export const HEALTH_TIMEOUT_MS = 5_000
export const CHAT_TIMEOUT_MS = 100_000

// Shown in error messages and the sidebar footer (local development only).
export const BACKEND_DISPLAY_URL = 'http://127.0.0.1:8000'

/**
 * Suggestion chips. Clicking one only FILLS the input box; the user still
 * presses Send. `prompt` is the text that gets inserted.
 */
export const SUGGESTIONS = [
  {
    id: 'stock',
    label: 'Check stock levels',
    prompt: 'Which products are out of stock?',
    icon: Package,
  },
  {
    id: 'prices',
    label: 'Check product prices',
    prompt: 'What are the current prices of our products?',
    icon: Tag,
  },
  {
    id: 'policy',
    label: 'Ask company policy',
    prompt: 'What does our company policy say about returns and refunds?',
    icon: FileText,
  },
  {
    id: 'order',
    label: 'Track an order',
    // Intentionally incomplete so the person adds their own order number.
    prompt: 'What is the status of order ',
    icon: Package,
  },
]

/** Right-hand "Capabilities" panel. Descriptions of what you can ask via chat. */
export const CAPABILITIES = [
  {
    id: 'sales',
    title: 'Sales',
    description: 'Ask about products, pricing and sales-related information.',
    icon: ShoppingCart,
  },
  {
    id: 'knowledge',
    title: 'Company knowledge',
    description: 'Ask about internal documents, processes and company information.',
    icon: BookOpen,
  },
  {
    id: 'support',
    title: 'Customer support',
    description: 'Ask about order details, support policies and troubleshooting steps.',
    icon: Headset,
  },
  {
    id: 'bi',
    title: 'Business insights',
    description: 'Ask for operational or business summaries and analysis.',
    icon: ChartColumn,
  },
]

/**
 * Business module navigation. Available modules have a real backend API.
 * Others display an explicit placeholder.
 */
export const PLANNED_MODULES = [
  {
    id: 'sales',
    available: true,
    label: 'Sales',
    icon: ChartColumn,
    summary: 'A dashboard for products, pricing, quotations and sales activity.',
    planned: ['Product and stock overview', 'Quotation history', 'Sales activity summaries'],
  },
  {
    id: 'knowledge',
    available: true,
    label: 'Knowledge Base',
    icon: BookOpen,
    summary: 'A workspace for company documents used by the knowledge agent.',
    planned: ['Document library', 'Document upload and indexing status', 'Source browsing'],
  },
  {
    id: 'support',
    available: true,
    label: 'Customer Support',
    icon: Headset,
    summary: 'A view of support tickets, order lookups and resolution status.',
    planned: ['Ticket list and status', 'Order lookup', 'Escalation tracking'],
  },
  {
    id: 'bi',
    available: true,
    label: 'Business Intelligence',
    icon: ChartPie,
    summary: 'Charts and summaries of business performance.',
    planned: ['KPI overview', 'Trend charts', 'Scheduled summaries'],
  },
]
