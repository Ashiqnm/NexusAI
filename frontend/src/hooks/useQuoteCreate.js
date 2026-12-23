import { useEffect, useRef, useState } from 'react'
import { createQuote } from '../services/api'
import { generateId } from '../utils/ids'
import { requestForAttempt } from '../utils/quoteCreate'

const emptyDraft = {selection:null, discountPercent:'0', gstPercent:''}

// Owned by the authenticated workspace so pending requests survive in-app navigation.
// No quotation data is written to browser storage. Unmount (sign-out or reload) clears it.
export function useQuoteCreate({onAuthFailure}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(emptyDraft)
  const [phase, setPhase] = useState('idle')
  const [message, setMessage] = useState('')
  const [revision, setRevision] = useState(0)
  const pending = useRef(null)
  const active = useRef(null)
  const authFailure = useRef(onAuthFailure)
  useEffect(() => {authFailure.current = onAuthFailure}, [onAuthFailure])
  useEffect(() => () => {
    // Stop waiting when the workspace unmounts. The server may still finish.
    active.current?.abort()
    active.current = null
  }, [])

  function start() {
    if (active.current || pending.current) {setOpen(true); return}
    setDraft(emptyDraft)
    setPhase('idle')
    setMessage('')
    setOpen(true)
  }

  function edit(key, value) {
    if (active.current || pending.current) return
    setDraft(current => ({...current,[key]:value}))
    setMessage('')
    setPhase('idle')
  }

  function dismiss() {
    if (active.current || pending.current) return
    setDraft(emptyDraft)
    setPhase('idle')
    setMessage('')
    setOpen(false)
  }

  function discardPending() {
    // Call only after the user explicitly confirms the uncertain outcome.
    if (active.current || !pending.current) return
    pending.current = null
    setDraft(emptyDraft)
    setOpen(false)
    setPhase('idle')
    setMessage('Pending request discarded. Check the refreshed quotation list before creating another record.')
    setRevision(r => r+1)
  }

  async function submit() {
    if (active.current) return
    const isRetry = pending.current !== null
    let payload
    try {
      payload = requestForAttempt(pending.current, draft, generateId)
    } catch (error) {
      setPhase('invalid')
      setMessage(error.message)
      return
    }
    // Keep the same ID and normalized payload for any ambiguous result.
    pending.current = payload
    const controller = new AbortController()
    active.current = controller
    setPhase('sending')
    setMessage('')
    try {
      const result = await createQuote(payload, {signal:controller.signal})
      if (controller.signal.aborted) return
      pending.current = null
      setDraft(emptyDraft)
      setOpen(false)
      setPhase('success')
      setMessage(result.status === 'already_created'
        ? 'Draft quotation already saved. No duplicate was created.'
        : 'Draft quotation created successfully.')
      setRevision(r => r+1)
    } catch (error) {
      if (controller.signal.aborted) return
      if (error.kind === 'auth_required' || error.kind === 'forbidden') {
        setPhase('retry')
        setMessage('Access rejected. Check your sign-in before continuing.')
        authFailure.current?.()
      } else if (!isRetry && error.kind === 'validation') {
        // A first-request validation rejection happens before the insert.
        pending.current = null
        setPhase('invalid')
        setMessage(error.userMessage || 'Check the quotation details.')
      } else {
        setPhase('retry')
        setMessage(error.userMessage || 'Quotation creation could not be confirmed.')
      }
    } finally {
      if (active.current === controller) active.current = null
    }
  }

  return {open, draft, phase, message, revision, start, edit, dismiss, discardPending, submit}
}
