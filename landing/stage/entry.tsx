import { createRoot } from 'react-dom/client'
import { HeroStage } from './HeroStage'

const el = document.getElementById('lt-hero-stage')
if (el) {
  createRoot(el).render(<HeroStage />)
  el.setAttribute('data-ready', '')
}
