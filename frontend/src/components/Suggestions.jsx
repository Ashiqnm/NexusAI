import { SUGGESTIONS } from '../config/constants'

/**
 * Suggestion chips. Clicking one FILLS the input box with an example question.
 * It never sends anything: the person reviews the text and presses Send.
 */
export default function Suggestions({ onPick }) {
  return (
    <div className="suggestions" role="group" aria-label="Suggested questions">
      {SUGGESTIONS.map(({ id, label, prompt, icon: Icon }) => (
        <button key={id} type="button" className="chip" onClick={() => onPick(prompt)}>
          <Icon size={16} aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  )
}
