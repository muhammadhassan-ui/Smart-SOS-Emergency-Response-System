import { ShieldCheck } from 'lucide-react'

export default function Brand({ compact = false }) {
  return (
    <a className={`brand ${compact ? 'brand-compact' : ''}`} href="/" aria-label="Mehfooz home">
      <span className="brand-mark"><ShieldCheck size={20} strokeWidth={2.2} /></span>
      <span className="brand-copy"><strong>mehfooz</strong><small>SAFETY, WITHIN REACH</small></span>
    </a>
  )
}
