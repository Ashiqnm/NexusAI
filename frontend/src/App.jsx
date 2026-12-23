import { lazy, Suspense, useEffect, useState } from 'react'
import Header from './components/Header'
import AuthGate from './components/AuthGate'
import Sidebar from './components/Sidebar'
import ChatView from './components/ChatView'
import ModulePlaceholder from './components/ModulePlaceholder'
import { PLANNED_MODULES } from './config/constants'
import { useChat } from './hooks/useChat'
import { useHealth } from './hooks/useHealth'
import { useCustomerCreate } from './hooks/useCustomerCreate'
import { useLeadCreate } from './hooks/useLeadCreate'
import { useQuoteCreate } from './hooks/useQuoteCreate'
import { useTicketLifecycle } from './hooks/useTicketLifecycle'
import { useSupportTicket } from './hooks/useSupportTicket'
import './App.css'

const SupervisorWorkspace = lazy(() => import('./components/SupervisorWorkspace'))
const BusinessDashboard = lazy(() => import('./components/BusinessDashboard'))
const SalesWorkspace = lazy(() => import('./components/SalesWorkspace'))
const KnowledgeWorkspace = lazy(() => import('./components/KnowledgeWorkspace'))
const SupportWorkspace = lazy(() => import('./components/SupportWorkspace'))

/**
 * App is the "owner" of all shared state. Children receive what they need as
 * props (data flows down) and report events through callback props (events
 * flow up). This pattern is called "lifting state up".
 *
 *   useHealth()  -> backend status    -> Header / ChatView
 *   useChat()    -> conversation      -> ChatView
 *   draft        -> text in the input -> ChatView / ChatInput
 */
export default function App() {
  return (
    <AuthGate>
      {({ profile, signOut, onAuthFailure }) => (
        <Workspace key={profile.userId} profile={profile} onSignOut={signOut} onAuthFailure={onAuthFailure} />
      )}
    </AuthGate>
  )
}

function Workspace({ profile, onSignOut, onAuthFailure }) {
  const health = useHealth()
  const customerCreate = useCustomerCreate({ onAuthFailure })
  const leadCreate = useLeadCreate({ onAuthFailure })
  const quoteCreate = useQuoteCreate({ onAuthFailure })
  const supportTicket = useSupportTicket({onAuthFailure})
  const ticketLifecycle = useTicketLifecycle({onAuthFailure})
  // If a chat request fails because the backend is unreachable, re-check health
  // so the status pill in the header stays truthful.
  const chat = useChat({ onConnectionError: health.refresh, onAuthFailure })

  const [activeView, setActiveView] = useState('chat') // 'chat' | module id
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false) // desktop rail
  const [mobileNavOpen, setMobileNavOpen] = useState(false) // phone drawer
  const [draft, setDraft] = useState('')

  // Escape closes the mobile drawer.
  useEffect(() => {
    if (!mobileNavOpen) return
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMobileNavOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [mobileNavOpen])

  function handleNavigate(view) {
    setActiveView(view)
    setMobileNavOpen(false)
  }

  function handleNewConversation() {
    chat.newConversation() // new session ID + empty history + cancel pending request
    setDraft('')
    setActiveView('chat')
    setMobileNavOpen(false)
  }

  const activeModule = PLANNED_MODULES.find((m) => m.id === activeView)
  const title = activeView === 'supervisor' ? 'Supervisor AI' : activeModule ? activeModule.label : 'AI Command Center'

  return (
    <div className={`app${sidebarCollapsed ? ' app--collapsed' : ''}`}>
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        activeView={activeView}
        onNavigate={handleNavigate}
        onNewConversation={handleNewConversation}
        profile={profile}
        onSignOut={onSignOut}
      />

      {/* Dark overlay behind the phone drawer; clicking it closes the drawer. */}
      {mobileNavOpen ? (
        <div className="scrim" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />
      ) : null}

      <div className="main">
        <Header
          title={title}
          sidebarCollapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed((v) => !v)}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          health={health}
        />

        <main className="content">
          {activeView === 'supervisor' ? (
            <Suspense fallback={<div className="placeholder" role="status">Loading supervisor…</div>}>
              <SupervisorWorkspace onAuthFailure={onAuthFailure} onNavigate={handleNavigate}/>
            </Suspense>
          ) : activeView === 'sales' ? (
            <Suspense fallback={<div className="placeholder" role="status">Loading sales workspace…</div>}>
              <SalesWorkspace onAuthFailure={onAuthFailure} customerCreate={customerCreate} leadCreate={leadCreate} quoteCreate={quoteCreate} />
            </Suspense>
          ) : activeView === 'bi' ? (
            <Suspense fallback={<div className="placeholder" role="status">Loading business dashboard…</div>}>
              <BusinessDashboard onAuthFailure={onAuthFailure} />
            </Suspense>
          ) : activeView === 'knowledge' ? (
            <Suspense fallback={<div className="placeholder" role="status">Loading knowledge workspace…</div>}>
              <KnowledgeWorkspace onAuthFailure={onAuthFailure} />
            </Suspense>
          ) : activeView === 'support' ? (
            <Suspense fallback={<div className="placeholder" role="status">Loading customer support…</div>}>
              <SupportWorkspace onAuthFailure={onAuthFailure} ticketState={supportTicket} lifecycleState={ticketLifecycle} />
            </Suspense>
          ) : activeModule ? (
            <ModulePlaceholder module={activeModule} onOpenChat={() => handleNavigate('chat')} />
          ) : (
            <ChatView chat={chat} draft={draft} onDraftChange={setDraft} health={health} />
          )}
        </main>
      </div>
    </div>
  )
}
