import { useRef, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import CapabilitiesPanel from './CapabilitiesPanel'
import ChatInput from './ChatInput'
import ChatWindow from './ChatWindow'
import Suggestions from './Suggestions'
import { BACKEND_DISPLAY_URL } from '../config/constants'

/**
 * The AI Chat page: conversation + suggestions + composer (+ capabilities).
 *
 * It owns no chat data. `chat` (from useChat) and `draft` (the text in the
 * input box) are owned by App and passed down, so they survive switching to
 * another page and back.
 */
export default function ChatView({ chat, draft, onDraftChange, health }) {
  const textareaRef = useRef(null)
  // Bumping this number tells ChatInput "focus yourself" (see its useEffect).
  const [focusRequest, setFocusRequest] = useState(0)

  /** Put text into the input box WITHOUT sending it. */
  function fillDraft(text) {
    onDraftChange(text)
    setFocusRequest((n) => n + 1)
  }

  return (
    <div className="chat-layout">
      <section className="chat-col" aria-label="AI Chat">
        {health.status === 'offline' ? (
          <div className="banner banner--danger" role="alert">
            <TriangleAlert size={18} aria-hidden="true" />
            <p>
              <strong>Backend offline.</strong> NexusAI can&apos;t reach the FastAPI server at{' '}
              <code>{BACKEND_DISPLAY_URL}</code>. Start it, then press the refresh button in the
              header. Sending a message will not work until it is back.
            </p>
          </div>
        ) : null}

        <ChatWindow
          messages={chat.messages}
          isLoading={chat.isLoading}
          onEditAndResend={fillDraft}
        />

        <Suggestions onPick={fillDraft} />

        <ChatInput
          value={draft}
          onChange={onDraftChange}
          onSubmit={chat.sendMessage}
          isLoading={chat.isLoading}
          textareaRef={textareaRef}
          focusRequest={focusRequest}
          sessionLabel={chat.sessionId.slice(0, 8)}
          sessionTitle={`Conversation session ID: ${chat.sessionId}. It groups messages together and is not a password.`}
        />
      </section>

      <CapabilitiesPanel />
    </div>
  )
}
