import { Network, Layers, LogOut, MessageSquare, Plus, UserRound, X } from 'lucide-react'
import Logo from './Logo'
import { PLANNED_MODULES } from '../config/constants'

function NavItem({ icon: Icon, label, active, collapsed, badge, onClick }) {
  return (
    <button
      type="button"
      className={`nav-item${active ? ' nav-item--active' : ''}`}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      // When the sidebar is collapsed to icons only, the title acts as a tooltip.
      title={collapsed ? label : undefined}
    >
      <Icon size={18} className="nav-item__icon" />
      <span className="nav-item__label">{label}</span>
      {badge ? <span className="pill nav-item__badge">{badge}</span> : null}
    </button>
  )
}

/**
 * Left navigation.
 *
 * AI Chat, Sales catalog and Business Intelligence are live. Remaining module pages
 * are explicitly marked "Soon" until their endpoints are ready.
 */
export default function Sidebar({
  collapsed,
  mobileOpen,
  onCloseMobile,
  activeView,
  onNavigate,
  onNewConversation,
  profile,
  onSignOut,
}) {
  return (
    <aside
      id="app-sidebar"
      className={`sidebar${mobileOpen ? ' sidebar--open' : ''}`}
      aria-label="Primary navigation"
    >
      <div className="sidebar__brand">
        <Logo size={34} />
        <span className="sidebar__brand-name">
          Nexus<span className="accent-text">AI</span>
        </span>
        <button
          type="button"
          className="icon-btn icon-btn--sm only-mobile sidebar__close"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
        >
          <X size={18} />
        </button>
      </div>

      <button
        type="button"
        className="btn btn--primary sidebar__new"
        onClick={onNewConversation}
        aria-label="New conversation"
        title={collapsed ? 'New conversation' : undefined}
      >
        <Plus size={18} />
        <span className="nav-item__label">New conversation</span>
      </button>

      <nav className="sidebar__nav" aria-label="Modules">
        <p className="nav-heading">
          <Layers size={14} aria-hidden="true" />
          <span className="nav-item__label">AI Workspace</span>
        </p>
        <NavItem
          icon={MessageSquare}
          label="AI Chat"
          active={activeView === 'chat'}
          collapsed={collapsed}
          onClick={() => onNavigate('chat')}
        />

        <NavItem icon={Network} label="Supervisor AI" active={activeView === 'supervisor'} collapsed={collapsed} onClick={() => onNavigate('supervisor')} />

        <p className="nav-heading nav-heading--spaced">
          <span className="nav-item__label">Business modules</span>
        </p>
        {PLANNED_MODULES.map((module) => (
          <NavItem
            key={module.id}
            icon={module.icon}
            label={module.label}
            badge={module.available ? undefined : "Soon"}
            active={activeView === module.id}
            collapsed={collapsed}
            onClick={() => onNavigate(module.id)}
          />
        ))}
      </nav>

      <div className="sidebar__footer sidebar__account">
        <UserRound size={19} aria-hidden="true" />
        <div className="nav-item__label">
          <span className="sidebar__footer-title">Signed in</span>
          <span className="sidebar__footer-sub" title={profile.email}>{profile.email}</span>
        </div>
        <button type="button" className="icon-btn sidebar__signout"
          onClick={onSignOut} aria-label="Sign out" title="Sign out">
          <LogOut size={19} />
        </button>
      </div>
    </aside>
  )
}
