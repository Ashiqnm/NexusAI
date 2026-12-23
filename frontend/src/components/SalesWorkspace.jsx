import { lazy, Suspense, useState } from 'react'
import { Package, UserRound, ChartColumn, FileText, Clock } from 'lucide-react'
import SalesDashboard from './SalesDashboard'
import './CRMWorkspace.css'

const CRMPanel = lazy(() => import('./CRMPanel'))
const sections = [
  { id: 'products', label: 'Products', icon: Package },
  { id: 'customers', label: 'Customers', icon: UserRound },
  { id: 'leads', label: 'Leads', icon: ChartColumn },
  { id: 'quotations', label: 'Quotations', icon: FileText },
  { id: 'followups', label: 'Follow-ups', icon: Clock },
]

export default function SalesWorkspace({ onAuthFailure, customerCreate, leadCreate, quoteCreate }) {
  const [section, setSection] = useState('products')
  return <div className="sales-workspace">
    <nav className="crm-nav" aria-label="Sales sections">
      {sections.map(({ id, label, icon: Icon }) =>
        <button key={id} type="button" className="crm-nav-button" aria-pressed={section === id}
          onClick={() => setSection(id)}>
          <Icon size={17} aria-hidden="true" />{label}
        </button>)}
    </nav>
    {section === 'products' ? <SalesDashboard onAuthFailure={onAuthFailure} /> :
      <Suspense fallback={<div className="sales-state" role="status">Loading CRM workspace…</div>}>
        <CRMPanel section={section} onAuthFailure={onAuthFailure} customerCreate={customerCreate} leadCreate={leadCreate} quoteCreate={quoteCreate} />
      </Suspense>}
  </div>
}
