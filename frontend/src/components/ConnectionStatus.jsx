import { RefreshCw } from 'lucide-react'

const LABELS = {
  checking: 'Checking connection',
  online: 'Backend online',
  offline: 'Backend offline',
}

/**
 * Small status pill for the header.
 *
 * Props come from the useHealth hook (via App):
 *   status    'checking' | 'online' | 'offline'
 *   onRefresh re-runs GET /api/health
 *
 * Careful wording: "Backend online" means FastAPI answered /health. We never
 * claim the agents, n8n, Supabase or the AI models are healthy.
 */
export default function ConnectionStatus({ status, onRefresh }) {
  const isChecking = status === 'checking'
  const tooltip =
    status === 'online'
      ? 'The FastAPI backend answered its health check. This does not verify n8n, the agents, Supabase or the AI models.'
      : status === 'offline'
        ? 'The FastAPI backend did not answer its health check.'
        : 'Contacting the FastAPI backend…'

  return (
    <div className="conn" role="status" aria-live="polite" title={tooltip}>
      <span className={`conn__dot conn__dot--${status}`} aria-hidden="true" />
      <span className="conn__label">{LABELS[status]}</span>
      <button
        type="button"
        className="icon-btn icon-btn--sm"
        onClick={onRefresh}
        disabled={isChecking}
        aria-label="Re-check backend connection"
        title="Re-check backend connection"
      >
        <RefreshCw size={15} className={isChecking ? 'spin' : undefined} />
      </button>
    </div>
  )
}
