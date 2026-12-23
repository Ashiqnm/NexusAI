import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Pencil, TriangleAlert } from 'lucide-react'
import Logo from './Logo'
import MarkdownContent from './MarkdownContent'
import { copyToClipboard } from '../utils/clipboard'

/**
 * One message in the conversation. Three kinds:
 *  - user       : plain text typed by the person (React escapes it)
 *  - assistant  : Markdown returned by the real backend, rendered safely
 *  - error      : a frontend-generated notice about a real failure
 */
export default function ChatMessage({ message, onEditAndResend }) {
  if (message.role === 'user') {
    return (
      <li className="msg msg--user">
        <div className="bubble bubble--user">
          <span className="sr-only">You said: </span>
          {message.content}
        </div>
      </li>
    )
  }

  if (message.role === 'error') {
    return (
      <li className="msg msg--assistant">
        <div className="avatar avatar--error" aria-hidden="true">
          <TriangleAlert size={18} />
        </div>
        <div className="bubble bubble--error" role="alert">
          <p className="error-title">Message not delivered</p>
          <p className="error-text">{message.content}</p>
          {message.retryText ? (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => onEditAndResend(message.retryText)}
            >
              <Pencil size={14} />
              Edit and resend
            </button>
          ) : null}
        </div>
      </li>
    )
  }

  return <AssistantMessage message={message} />
}

function AssistantMessage({ message }) {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef(null)

  // Clear the "Copied" reset timer if the message unmounts first.
  useEffect(() => () => clearTimeout(timerRef.current), [])

  async function handleCopy() {
    // We copy the raw Markdown text exactly as the backend sent it.
    const ok = await copyToClipboard(message.content)
    if (!ok) return
    setCopied(true)
    clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => setCopied(false), 2000)
  }

  return (
    <li className="msg msg--assistant">
      <div className="avatar" aria-hidden="true">
        <Logo size={20} />
      </div>
      <div className="assistant-col">
        <div className="bubble bubble--assistant">
          <span className="sr-only">NexusAI replied: </span>
          <MarkdownContent>{message.content}</MarkdownContent>
        </div>
        <div className="msg-actions">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={handleCopy}
            aria-label={copied ? 'Response copied' : 'Copy response'}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>
    </li>
  )
}
