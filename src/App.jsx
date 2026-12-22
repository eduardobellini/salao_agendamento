import { useState, useEffect, useLayoutEffect, lazy, Suspense } from 'react'
import AgendamentoPage from './pages/AgendamentoPage'
import MeusAgendamentosPage from './pages/MeusAgendamentosPage'
import { Spinner } from './components/shared/UI'

const AgendaPage = lazy(() => import('./pages/AgendaPage'))

const TABS = [
  { id: 'agendamento',       label: 'Agendar',       icon: 'calendar-plus'  },
  { id: 'meus-agendamentos', label: 'Meus horários', icon: 'calendar-user'  },
  { id: 'painel',            label: 'Gestão',        icon: 'building-store' },
]

function viewFromHash() {
  const h = window.location.hash.replace(/^#\/?/, '').toLowerCase()
  if (['painel', 'gestao', 'salao', 'agenda', 'financeiro'].includes(h)) return 'painel'
  if (['meus-agendamentos', 'horarios'].includes(h)) return 'meus-agendamentos'
  return 'agendamento'
}

export default function App() {
  const [view, setView] = useState(() => viewFromHash())
  const [painelMontado, setPainelMontado] = useState(() => viewFromHash() === 'painel')

  useEffect(() => {
    const onHash = () => {
      const next = viewFromHash()
      setView(next)
      if (next === 'painel') setPainelMontado(true)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // As abas dividem a mesma rolagem: cada uma abre do topo
  useLayoutEffect(() => { window.scrollTo(0, 0) }, [view])

  function selectView(nextView) {
    setView(nextView)
    if (nextView === 'painel') setPainelMontado(true)
    const targetHash = nextView === 'painel' ? '#gestao' : ''
    if (targetHash) {
      window.history.replaceState(null, '', targetHash)
    } else if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
  }

  return (
    <div className="min-h-svh font-sans">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-modal
          focus:bg-white focus:text-gray-900 focus:px-4 focus:py-2 focus:rounded-xl focus:shadow-float focus:text-sm focus:font-medium"
      >
        Pular para o conteúdo
      </a>

      {/* ── Navbar superior ── */}
      {/* O ::before cobre o vão acima do cabeçalho quando o iPhone "estica" a página */}
      <nav
        aria-label="Principal"
        className="sticky top-0 z-nav bg-brand-900 text-gray-50 border-b border-white/10
          before:content-[''] before:absolute before:inset-x-0 before:bottom-full before:h-[50vh] before:bg-brand-900"
      >
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 shrink-0">
            <img src="/studio-icon.svg" alt="" width="36" height="36" className="w-9 h-9 rounded-xl" />
            <span className="grid gap-0.5 leading-none">
              <strong className="font-display font-normal text-[1.3rem] leading-none tracking-normal">
                Mediterrâneo
              </strong>
              <span className="text-xs text-petal-400">Studio de Beleza</span>
            </span>
          </div>

          {/* Abas no topo apenas no desktop */}
          <div className="hidden sm:flex items-center gap-1">
            {TABS.map(t => {
              const active = view === t.id
              return (
                <button
                  key={t.id}
                  onClick={() => selectView(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-lg text-sm
                    transition-colors duration-200 active:scale-[0.97] whitespace-nowrap
                    ${active
                      ? 'bg-petal-300 text-brand-900 font-bold'
                      : 'text-petal-400 font-medium hover:text-white hover:bg-white/10'}`}
                >
                  <i className={`ti ti-${t.icon} text-sm`} aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              )
            })}
          </div>
        </div>
      </nav>

      {/* ── Páginas — mantidas montadas para preservar estado de auth ── */}
      {/* padding inferior no mobile para não ficar escondido atrás da barra ── */}
      <main id="conteudo" className="pb-24 sm:pb-0">
        <div style={{ display: view === 'agendamento' ? 'block' : 'none' }}>
          <AgendamentoPage active={view === 'agendamento'} />
        </div>
        <div style={{ display: view === 'meus-agendamentos' ? 'block' : 'none' }}>
          <MeusAgendamentosPage />
        </div>
        {painelMontado && (
          <div style={{ display: view === 'painel' ? 'block' : 'none' }}>
            <Suspense
              fallback={
                <div className="min-h-[calc(100svh-65px)] flex items-center justify-center">
                  <Spinner size="md" />
                </div>
              }
            >
              <AgendaPage active={view === 'painel'} />
            </Suspense>
          </div>
        )}
      </main>

      {/* ── Navegação inferior (somente mobile) ── */}
      {/* O ::after estende o fundo da barra para baixo: no Safari do iPhone, ao
          arrastar a página, a barra de endereço flutuante muda de tamanho e a
          barra fixa fica alguns pixels acima da borda, mostrando o conteúdo por baixo */}
      <nav
        aria-label="Principal"
        className="sm:hidden fixed bottom-0 inset-x-0 z-nav bg-brand-900 border-t border-white/10 pb-safe
          after:content-[''] after:absolute after:inset-x-0 after:top-full after:h-[50vh] after:bg-brand-900"
      >
        <div className="grid grid-cols-3 max-w-lg mx-auto">
          {TABS.map(t => {
            const active = view === t.id
            return (
              <button
                key={t.id}
                onClick={() => selectView(t.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 py-2.5
                  transition-colors active:bg-white/5
                  ${active ? 'text-petal-200' : 'text-petal-400/70'}`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 h-0.5 w-10 rounded-full bg-petal-300 transition-transform duration-300
                    ${active ? 'scale-x-100' : 'scale-x-0'}`}
                />
                <i className={`ti ti-${t.icon} text-2xl leading-none`} aria-hidden="true" />
                <span className="text-[11px] font-medium leading-none">{t.label}</span>
              </button>
            )
          })}
        </div>
      </nav>
    </div>
  )
}
