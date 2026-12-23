import { CAPABILITIES } from '../config/constants'

/**
 * Right-hand panel describing what you can ask NexusAI. Purely informational:
 * it shows no metrics and no live data.
 */
export default function CapabilitiesPanel() {
  return (
    <aside className="capabilities" aria-label="Capabilities">
      <h2 className="capabilities__title">Capabilities</h2>
      <p className="capabilities__intro">
        Ask in plain language. You don&apos;t need to choose a module first.
      </p>
      <ul className="capabilities__list">
        {CAPABILITIES.map(({ id, title, description, icon: Icon }) => (
          <li key={id} className="capability">
            <span className="capability__icon" aria-hidden="true">
              <Icon size={20} />
            </span>
            <div>
              <h3 className="capability__title">{title}</h3>
              <p className="capability__text">{description}</p>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  )
}
