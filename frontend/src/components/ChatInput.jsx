import { useEffect, useId, useLayoutEffect, useState } from 'react'
import { LoaderCircle, Paperclip, Send } from 'lucide-react'
import { MAX_MESSAGE_CHARS } from '../config/constants'
import { countChars } from '../utils/validation'

const MAX_TEXTAREA_HEIGHT = 200 // px, then the box scrolls

/**
 * Message composer.
 *
 * It is a "controlled" component: the text lives in a parent (App) and arrives
 * as `value`; every keystroke calls `onChange`. That is what lets suggestion
 * chips fill the box from outside.
 *
 * Keyboard: Enter sends, Shift+Enter inserts a new line.
 */
export default function ChatInput({
  value,
  onChange,
  onSubmit,
  isLoading,
  textareaRef,
  focusRequest,
  sessionLabel,
  sessionTitle,
}) {
  const [submitError, setSubmitError] = useState('')
  const errorId = useId()
  const hintId = useId()

  const trimmed = value.trim()
  const length = countChars(trimmed)
  const overLimit = length > MAX_MESSAGE_CHARS
  const showCounter = length >= MAX_MESSAGE_CHARS * 0.8
  const canSend = !isLoading && trimmed.length > 0 && !overLimit

  // Auto-grow the textarea with its content.
  useLayoutEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, MAX_TEXTAREA_HEIGHT)}px`
  }, [value, textareaRef])

  // When the parent asks (a suggestion was picked, or "Edit and resend"),
  // focus the box and put the caret at the end of the text.
  useEffect(() => {
    if (!focusRequest) return
    const el = textareaRef.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [focusRequest, textareaRef])

  function submit() {
    const result = onSubmit(value)
    if (result.ok) {
      setSubmitError('')
      onChange('') // clear only when the message was accepted
    } else {
      setSubmitError(result.error) // keep the text so nothing is lost
    }
  }

  function handleKeyDown(event) {
    // isComposing: don't send while an IME (e.g. Japanese/Chinese input) is mid-word.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      submit()
    }
  }

  function handleChange(event) {
    setSubmitError('')
    onChange(event.target.value)
  }

  const errorText = submitError || (overLimit ? `Message is too long. Please shorten it to ${MAX_MESSAGE_CHARS.toLocaleString()} characters or fewer.` : '')

  return (
    <div className="composer">
      <form
        className={`composer__box${errorText ? ' composer__box--invalid' : ''}`}
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        {/* Document upload has no backend API yet, so this is shown but disabled. */}
        <span className="composer__attach" title="Document upload is not connected yet">
          <button type="button" className="icon-btn" disabled aria-label="Attach a file (not connected yet)">
            <Paperclip size={18} />
          </button>
        </span>

        <label htmlFor="chat-input" className="sr-only">
          Message NexusAI
        </label>
        <textarea
          id="chat-input"
          ref={textareaRef}
          className="composer__input"
          rows={1}
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder="Ask NexusAI about your business…"
          aria-invalid={Boolean(errorText)}
          aria-describedby={`${hintId}${errorText ? ` ${errorId}` : ''}`}
          autoComplete="off"
          spellCheck
        />

        <button type="submit" className="btn btn--primary composer__send" disabled={!canSend}>
          {isLoading ? <LoaderCircle size={18} className="spin" /> : <Send size={18} />}
          <span>{isLoading ? 'Sending' : 'Send'}</span>
        </button>
      </form>

      {errorText ? (
        <p id={errorId} className="composer__error" role="alert">
          {errorText}
        </p>
      ) : null}

      <div className="composer__foot">
        <p id={hintId} className="composer__hint">
          Responses may require verification. Enter to send, Shift+Enter for a new line.
        </p>
        <p className="composer__meta">
          {showCounter ? (
            <span className={`counter${overLimit ? ' counter--over' : ''}`}>
              {length.toLocaleString()} / {MAX_MESSAGE_CHARS.toLocaleString()}
            </span>
          ) : null}
          <span className="session" title={sessionTitle}>
            Session {sessionLabel}
          </span>
        </p>
      </div>
    </div>
  )
}
