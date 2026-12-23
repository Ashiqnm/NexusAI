import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import ConnectionStatus from './ConnectionStatus'

/**
 * Top bar: sidebar toggle, page title and backend connection status.
 *
 * Two toggle buttons exist, but CSS shows only the one that fits the screen:
 *   - phones/tablets: a hamburger that opens the slide-in drawer
 *   - desktop: a button that collapses/expands the sidebar rail
 */
export default function Header({
  title,
  sidebarCollapsed,
  onToggleCollapsed,
  onOpenMobileNav,
  health,
}) {
  return (
    <header className="header">
      <button
        type="button"
        className="icon-btn only-mobile"
        onClick={onOpenMobileNav}
        aria-label="Open navigation menu"
      >
        <Menu size={20} />
      </button>

      <button
        type="button"
        className="icon-btn only-desktop"
        onClick={onToggleCollapsed}
        aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        aria-expanded={!sidebarCollapsed}
        title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {sidebarCollapsed ? <PanelLeftOpen size={20} /> : <PanelLeftClose size={20} />}
      </button>

      <h1 className="header__title">{title}</h1>

      <ConnectionStatus status={health.status} onRefresh={health.refresh} />
    </header>
  )
}
