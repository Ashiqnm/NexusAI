import { useEffect, useState } from 'react'
import Logo from './Logo'

/**
 * Loading indicator shown while we wait for POST /api/chat.
 *
 * Replies are not streamed and can take several seconds (up to 90 s), so we
 * count the seconds and, after a while, explain that it is still working.
 * The component only exists while a request is pending, so the timer starts
 * at 0 each time and is cleaned up automatically when the reply arrives.
 */
export default function TypingIndicator() {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [])

  const text =
    seconds < 8
      ? 'NexusAI is working on it…'
      : `Still working… ${seconds}s. Complex questions can take up to 90 seconds.`

  return (
    <div className="msg msg--assistant" role="status" aria-live="polite">
      <div className="avatar" aria-hidden="true">
        <Logo size={20} />
      </div>
      <div className="bubble bubble--typing">
        <span className="dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span className="typing-text">{text}</span>
      </div>
    </div>
  )
}
