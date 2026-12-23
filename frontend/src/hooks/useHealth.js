/**
 * useHealth: tracks whether the FastAPI backend answers GET /health.
 *
 * status is one of:
 *   'checking' - a request is in flight
 *   'online'   - FastAPI replied { status: "running" }
 *   'offline'  - no usable reply (see `message` for the reason)
 *
 * "online" ONLY means the FastAPI process responded. It does not prove that
 * n8n, the five agents, Supabase or the model providers are working, and the
 * UI is careful never to claim that.
 *
 * The check runs once on startup and again only when asked (refresh button or
 * after a chat request hits a connection error). There is no polling.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { checkHealth } from '../services/api'

export function useHealth() {
  const [state, setState] = useState({ status: 'checking', message: '', checkedAt: null })
  const controllerRef = useRef(null)

  const refresh = useCallback(async () => {
    // Cancel an older check so results cannot arrive out of order.
    controllerRef.current?.abort()
    const controller = new AbortController()
    controllerRef.current = controller

    setState((prev) => ({ ...prev, status: 'checking', message: '' }))

    try {
      await checkHealth({ signal: controller.signal })
      if (controllerRef.current !== controller) return
      setState({ status: 'online', message: '', checkedAt: new Date() })
    } catch (err) {
      if (err?.kind === 'aborted' || controllerRef.current !== controller) return
      setState({
        status: 'offline',
        message: err?.userMessage ?? 'The backend did not respond.',
        checkedAt: new Date(),
      })
    }
  }, [])

  // Check once on startup; cancel if the app unmounts.
  useEffect(() => {
    refresh()
    return () => controllerRef.current?.abort()
  }, [refresh])

  return { ...state, refresh }
}
