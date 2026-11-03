import { useEffect, useState } from 'react'
import { Stage } from './kit/stage'
import { Window, Bar, Text } from './kit/window'
import { Tabs } from './kit/controls/Tabs'
import { Field } from './kit/controls/Field'
import { Collapse } from './kit/motion/Collapse'
import { Roll } from './kit/motion/Roll'
import { States } from './kit/motion/States'
import { Stream } from './kit/motion/Stream'
import { Spinner } from './kit/parts/Spinner'
import { Chart } from './kit/chart'
import type { Act } from './kit/act'
import type { Theme } from './kit/looks'
import './hero-stage.css'

// Landing hero: the two ways in, in one picture. The PetrolPrice app shows
// pump prices by market; the pointer switches the table to Diesel and the
// prices roll. Then an assistant card on the window's edge asks the same
// question in plain English, calls get_fuel_prices over MCP, and the two
// markets it reads light up in the table while the answer streams in.
// Plays once in view; the poster is the payoff (Diesel, answer shown).
//
// Real strings: the title, the two tabs, three markets and their prices, the
// question, the tool call, the answer. Everything else is placeholder.
// Prices are the live feed's (published 2026-10-26), per litre in EUR.

type Tool = 'idle' | 'run' | 'done'
type S = {
  fuel: 0 | 1
  draft: string
  focus: boolean
  sent: boolean
  tool: Tool
  words: number
}

const Q = 'Diesel in Germany vs France?'
const A = 'Diesel is €2.30/L in Germany and €2.35/L in France: a 50 L tank costs €2.50 more in France.'
const WORDS = A.split(' ').length

const MARKETS = [
  { cc: 'de', name: 'Germany', price: ['2.17', '2.30'], trend: [[2.02, 2.06, 2.04, 2.1, 2.13, 2.11, 2.17], [2.12, 2.15, 2.18, 2.2, 2.24, 2.27, 2.3]] },
  { cc: 'fr', name: 'France', price: ['2.18', '2.35'], trend: [[2.08, 2.05, 2.1, 2.12, 2.11, 2.15, 2.18], [2.2, 2.22, 2.21, 2.27, 2.3, 2.32, 2.35]] },
  { cc: 'nl', name: 'Netherlands', price: ['2.31', '2.47'], trend: [[2.24, 2.26, 2.25, 2.28, 2.27, 2.3, 2.31], [2.36, 2.38, 2.4, 2.41, 2.44, 2.45, 2.47]] },
] as const
// Filler rows: real flags (the product's signature), names and prices as bars
const FILLER = [
  { cc: 'es', w: 52, p: 34, trend: [[3, 4, 3.6, 4.2, 4, 4.4, 4.6], [3.4, 3.8, 4, 4.1, 4.5, 4.4, 4.8]] },
  { cc: 'it', w: 40, p: 36, trend: [[4.2, 4, 4.3, 4.1, 4.4, 4.6, 4.5], [4, 4.3, 4.4, 4.6, 4.5, 4.8, 4.9]] },
  { cc: 'gb', w: 70, p: 32, trend: [[3.8, 3.9, 4.1, 4, 4.2, 4.1, 4.3], [4, 4.2, 4.1, 4.4, 4.5, 4.6, 4.7]] },
  { cc: 'at', w: 46, p: 34, trend: [[4.1, 4.2, 4, 4.3, 4.4, 4.3, 4.5], [4.2, 4.3, 4.5, 4.4, 4.6, 4.8, 4.8]] },
]

const initial: S = { fuel: 0, draft: '', focus: false, sent: false, tool: 'idle', words: 0 }
const poster: S = { fuel: 1, draft: '', focus: false, sent: true, tool: 'done', words: WORDS }

const REST = { wide: { x: 560, y: 110 }, compact: { x: 322, y: 40 } }

async function script(a: Act<S>) {
  await a.wait(900)

  // 1. Browse: switch the table to Diesel; every price rolls to its new figure
  a.mark('tab')
  await a.move({ at: 'tab-diesel', x: 0.62, y: 0.86 })
  await a.wait(250)
  await a.click()
  await a.set({ fuel: 1 })
  await a.wait(1300)

  // 2. Ask: the same question, typed to the assistant
  a.mark('ask')
  await a.move({ at: 'composer', x: 0.35, y: 0.5 })
  await a.click()
  await a.set({ focus: true })
  await a.type('draft', Q, { interval: 42 })
  await a.wait(350)
  await a.key('enter')
  a.put({ sent: true, draft: '', focus: false })
  void a.move('rest')
  await a.wait(500)

  // 3. The tool call: the two markets it reads light up in the table
  a.mark('tool')
  await a.set({ tool: 'run' })
  await a.wait(1200)
  await a.set({ tool: 'done' })
  await a.wait(350)

  // 4. The answer streams in; the payoff holds
  a.mark('answer')
  for (let i = 1; i <= WORDS; i++) {
    a.put({ words: i })
    await a.wait(45)
  }
  await a.wait(3000)
}

function useTheme(): Theme {
  const read = (): Theme => {
    if (typeof document === 'undefined') return 'light'
    const forced = document.documentElement.getAttribute('data-theme')
    if (forced === 'dark' || forced === 'light') return forced
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  const [theme, setTheme] = useState<Theme>(read)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = () => setTheme(read())
    mq.addEventListener('change', sync)
    const mo = new MutationObserver(sync)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      mq.removeEventListener('change', sync)
      mo.disconnect()
    }
  }, [])
  return theme
}

function Sidebar() {
  return (
    <div className="hs-side">
      <div className="hs-side-brand">
        <img src="/assets/brand/logo.svg" alt="" width={20} height={20} />
      </div>
      <div className="hs-side-group">
        <Bar w={44} h={6} tone={3} />
        <Bar w={52} h={6} tone={3} />
      </div>
      <div className="hs-side-group">
        <Bar w={40} h={5} tone={2} />
        <div className="hs-side-row" data-on>
          <Bar w={86} h={6} tone={5} />
        </div>
        <div className="hs-side-row"><Bar w={62} h={6} tone={3} /></div>
        <div className="hs-side-row"><Bar w={38} h={6} tone={3} /></div>
        <div className="hs-side-row"><Bar w={48} h={6} tone={3} /></div>
        <div className="hs-side-row"><Bar w={70} h={6} tone={3} /></div>
      </div>
    </div>
  )
}

function Table({ s, compact }: { s: S; compact: boolean }) {
  const cited = s.tool !== 'idle'
  return (
    <div className="hs-table">
      <div className="hs-row hs-row--head">
        <Bar w={44} h={5} tone={3} />
        <Bar w={30} h={5} tone={3} className="hs-num" />
        {!compact && <Bar w={36} h={5} tone={3} />}
      </div>
      {MARKETS.map((m, i) => (
        <div key={m.cc} className="hs-row" data-cited={(cited && i < 2) || undefined}>
          <span className="hs-market">
            <span className={`hs-flag fi fi-${m.cc}`} aria-hidden />
            <Text className="hs-name">{m.name}</Text>
          </span>
          <span className="hs-price hs-num">
            <Roll>{`€${m.price[s.fuel]}`}</Roll>
          </span>
          {!compact && <Chart className="hs-spark" data={m.trend[s.fuel].map((v) => v - 1.98)} width={88} height={22} dot={false} area={false} max={0.52} />}
        </div>
      ))}
      {FILLER.map((f) => (
        <div key={f.cc} className="hs-row hs-row--filler">
          <span className="hs-market">
            <span className={`hs-flag fi fi-${f.cc}`} aria-hidden />
            <Bar w={f.w} h={6} tone={3} />
          </span>
          <Bar w={f.p} h={6} tone={3} className="hs-num" />
          {!compact && <Chart className="hs-spark hs-spark--filler" data={f.trend[s.fuel].map((v) => v - 2.6)} width={88} height={22} dot={false} area={false} max={2.5} />}
        </div>
      ))}
    </div>
  )
}

function Assistant({ s }: { s: S }) {
  return (
    <div className="hs-chat">
      <div className="hs-chat-head">
        <span className="hs-chat-title">Assistant</span>
        <Bar w={14} h={14} r={4} tone={2} />
      </div>
      <div className="hs-thread">
        {/* An earlier exchange, placeholder: older turns leave out of the top */}
        <Bar w={150} h={26} r={13} tone={1} className="hs-past" />
        <Bar w="90%" h={6} r={3} tone={2} />
        <Bar w="76%" h={6} r={3} tone={2} />
        <Bar w="84%" h={6} r={3} tone={2} />
        <Bar w="40%" h={6} r={3} tone={2} />
        <Bar w={116} h={26} r={13} tone={1} className="hs-past" />
        <Bar w="82%" h={6} r={3} tone={2} />
        <Bar w="58%" h={6} r={3} tone={2} />
        <Collapse open={s.sent} reveal="drop" from="below">
          <div className="hs-q">
            <span>{Q}</span>
          </div>
        </Collapse>
        <Collapse open={s.tool !== 'idle'}>
          <div className="hs-tool">
            <img src="/assets/brand/logo.svg" alt="" width={14} height={14} />
            <span className="hs-tool-name">get_fuel_prices</span>
            <span className="hs-tool-args">DE, FR</span>
            <States
              className="hs-tool-state"
              value={s.tool === 'done' ? 'done' : 'run'}
              states={{
                run: <Spinner size={13} />,
                done: (
                  <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden>
                    <path d="M3.5 8.4 6.6 11.3 12.5 4.9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ),
              }}
            />
          </div>
        </Collapse>
        <Collapse open={s.words > 0}>
          <Stream className="hs-answer" text={A} count={s.words} />
        </Collapse>
      </div>
      <Field className="hs-composer" box={{ 'data-target': 'composer' }} value={s.draft} placeholder="Ask about fuel prices" focused={s.focus} />
    </div>
  )
}

export function HeroStage() {
  const theme = useTheme()
  return (
    <Stage
      width={1000}
      height={460}
      compact={{ below: 640, width: 358, height: 560 }}
      initial={initial}
      poster={poster}
      script={script}
      play="once"
      theme={theme}
      accent="#ff6a00"
      cursor={{ at: REST }}
      className="hs"
    >
      {(s, _rect, layout) => {
        const compact = layout === 'compact'
        const content = (
          <div className="hs-content">
            <Tabs className="hs-tabs" items={['Petrol', 'Diesel']} value={s.fuel} targets={['tab-petrol', 'tab-diesel']} data-cursor="pointer" />
            <Table s={s} compact={compact} />
          </div>
        )
        return (
          <>
            {compact ? (
              <Window title="Petrol and diesel" className="hs-win">
                {content}
              </Window>
            ) : (
              <Window title="Petrol and diesel" sidebar={<Sidebar />} sidebarWidth={168} className="hs-win">
                {content}
              </Window>
            )}
            <Assistant s={s} />
            <span data-target="rest" style={{ position: 'absolute', left: REST[layout].x, top: REST[layout].y }} />
          </>
        )
      }}
    </Stage>
  )
}
