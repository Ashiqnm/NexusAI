import { useEffect, useRef } from 'react'
import ChatMessage from './ChatMessage'
import TypingIndicator from './TypingIndicator'

/**
 * The scrollable conversation area.
 *
 * Shows a welcome heading when there are no messages yet. (That heading is
 * not an AI answer and no demo answers are ever shown.)
 */
export default function ChatWindow({ messages, isLoading, onEditAndResend }) {
  const scrollerRef = useRef(null)
  const isEmpty = messages.length === 0 && !isLoading

  // Scroll to the newest content whenever a message is added or loading starts/stops.
  useEffect(() => {
    const el = scrollerRef.current
    if (!el) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ top: el.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' })
  }, [messages.length, isLoading])

  return (
    <div
      ref={scrollerRef}
      className="chat-scroll"
      role="log"
      aria-label="Conversation"
      aria-live="polite"
      aria-relevant="additions"
    >
      {isEmpty ? (
        <div className="welcome">
          <h2 className="welcome__title">
            How can <span className="accent-text">NexusAI</span> help your business?
          </h2>
          <p className="welcome__text">
            Ask in plain language. Your question goes to the live NexusAI backend, and every answer
            you see here comes from it.
          </p>
        </div>
      ) : (
        <ol className="messages">
          {messages.map((message) => (
            <ChatMessage key={message.id} message={message} onEditAndResend={onEditAndResend} />
          ))}
          {isLoading ? <TypingIndicator /> : null}
        </ol>
      )}
    </div>
  )
}
