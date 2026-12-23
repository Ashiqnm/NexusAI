import { MessageSquare } from 'lucide-react'

/**
 * Placeholder for modules that are planned but have no backend API yet.
 * It is deliberately honest: no charts, no numbers, no sample records.
 */
export default function ModulePlaceholder({ module, onOpenChat }) {
  const Icon = module.icon

  return (
    <div className="placeholder">
      <section className="placeholder__card" aria-labelledby="placeholder-title">
        <span className="placeholder__icon" aria-hidden="true">
          <Icon size={28} />
        </span>

        <span className="badge badge--warn">Not connected yet</span>
        <h2 id="placeholder-title" className="placeholder__title">
          {module.label}
        </h2>
        <p className="placeholder__summary">{module.summary}</p>

        <p className="placeholder__note">
          This is a planned feature. No data is shown here because the backend does not provide an
          API for it yet. Nothing on this page is live or sample data.
        </p>

        <h3 className="placeholder__subtitle">Planned for this page</h3>
        <ul className="placeholder__list">
          {module.planned.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>

        <button type="button" className="btn btn--primary" onClick={onOpenChat}>
          <MessageSquare size={18} />
          Ask in AI Chat instead
        </button>
      </section>
    </div>
  )
}
