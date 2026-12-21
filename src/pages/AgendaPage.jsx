import { useState, useEffect, useRef } from 'react'
import {
  useFuncionarias,
  usePainelDoDia,
  useFinanceiroMes,
  entrarNaAgenda,
  sairDaAgenda,
  EVENTO_SESSAO_EXPIRADA,
} from '../hooks/useAgendamento'
import { Spinner, ErrorBox } from '../components/shared/UI'
import { VisaoDia } from '../components/salao/VisaoDia'
import { FinanceiroMes } from '../components/salao/FinanceiroMes'
import { FinanceiroPeriodo } from '../components/salao/FinanceiroPeriodo'
import { toLocalISODate } from '../components/salao/format'

// ─── Tela de senha da equipe ──────────────────────────────────────────────────

function PasswordScreen({ onAuth }) {
  const [val, setVal] = useState('')
  const [mostrarSenha, setMostrarSenha] = useState(false)
  const [err, setErr] = useState(null)
  const [loading, setLoading] = useState(false)

  // A senha é conferida no servidor, que devolve um token de sessão temporário.
  // É o token (e não a senha) que fica na memória e autoriza as consultas.
  async function submit(e) {
    e.preventDefault()
    setLoading(true)
    setErr(null)
    try {
      const token = await entrarNaAgenda(val)
      if (token) {
        onAuth(token)
      } else {
        setErr('Senha incorreta. Confira e tente de novo.')
        setVal('')
      }
    } catch (e) {
      setErr(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-[calc(100dvh-57px)] flex items-center justify-center p-6">
      <div className="bg-white rounded-3xl ring-1 ring-gray-900/5 p-7 sm:p-8 max-w-sm w-full shadow-soft">
        <div className="w-14 h-14 bg-brand-50 rounded-2xl flex items-center justify-center mx-auto mb-5">
          <i className="ti ti-building-store text-brand-600 text-2xl" aria-hidden="true" />
        </div>
        <h1 className="font-display text-2xl font-normal tracking-tight text-gray-900 text-center mb-1.5">
          Painel do Salão
        </h1>
        <p className="text-gray-500 text-sm text-center mb-6">
          Digite a senha da equipe para ver quanto entra hoje, a agenda e o financeiro do mês.
        </p>

        <form onSubmit={submit} className="flex flex-col gap-3">
          <label htmlFor="senha-painel" className="sr-only">
            Senha do salão
          </label>
          <div className="relative">
            <input
              id="senha-painel"
              type={mostrarSenha ? 'text' : 'password'}
              value={val}
              onChange={e => { setVal(e.target.value); setErr(null) }}
              placeholder="Digite a senha"
              autoFocus
              className={`w-full border rounded-xl pl-4 pr-11 py-3.5 text-gray-900
                focus:outline-none transition
                ${err
                  ? 'border-red-300 focus:ring-2 focus:ring-red-100'
                  : 'border-gray-200 focus:border-brand-500 focus:ring-2 focus:ring-brand-100'
                }`}
            />
            <button
              type="button"
              onClick={() => setMostrarSenha(v => !v)}
              aria-label={mostrarSenha ? 'Esconder senha' : 'Mostrar senha'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg
                text-gray-400 hover:text-gray-700 hover:bg-gray-100 flex items-center justify-center transition"
            >
              <i className={`ti ti-${mostrarSenha ? 'eye-off' : 'eye'} text-lg`} aria-hidden="true" />
            </button>
          </div>

          {err && (
            <p role="alert" className="text-sm text-red-600 flex items-center gap-1.5 -mt-0.5">
              <i className="ti ti-alert-circle" aria-hidden="true" />
              {err}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !val}
            className="w-full bg-brand-500 hover:bg-brand-600 disabled:bg-gray-200
              disabled:text-gray-400 text-white font-semibold py-3.5 rounded-2xl shadow-brand
              disabled:shadow-none transition-all flex items-center justify-center"
          >
            {loading ? <Spinner size="sm" color="white" /> : 'Entrar no painel'}
          </button>
        </form>
      </div>
    </div>
  )
}

// ─── Painel Principal do Salão (Dia a dia + Financeiro do Mês) ────────────────

export default function AgendaPage({ active = true }) {
  // Token de sessão devolvido pelo login. Fica só em memória (nunca em
  // localStorage), vale 12 h e autoriza cada consulta no servidor.
  const [senha, setSenha] = useState(null)

  // Sessão vencida ou revogada (ex.: a senha foi trocada): volta para o login.
  useEffect(() => {
    const expirar = () => setSenha(null)
    window.addEventListener(EVENTO_SESSAO_EXPIRADA, expirar)
    return () => window.removeEventListener(EVENTO_SESSAO_EXPIRADA, expirar)
  }, [])
  const [secao, setSecao] = useState('dia') // 'dia' | 'financeiro'

  const [date, setDate] = useState(() => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    return d
  })

  const [mesRef, setMesRef] = useState(() => {
    const d = new Date()
    return { ano: d.getFullYear(), mes: d.getMonth() + 1 }
  })

  const { funcionarias, loading: loadingF, error: errF } = useFuncionarias()
  const isoDate = toLocalISODate(date)

  const {
    agendamentos: agendamentosDia,
    canceladosDia,
    loading: loadingDia,
    error: errDia,
    refetch: refetchDia,
  } = usePainelDoDia(senha, isoDate, funcionarias)

  const {
    dados: dadosMes,
    loading: loadingMes,
    error: errMes,
    needsMigration,
    refetch: refetchMes,
  } = useFinanceiroMes(senha, mesRef.ano, mesRef.mes, secao === 'financeiro')

  function atualizarTudo() {
    refetchDia()
    if (secao === 'financeiro') refetchMes()
  }

  // Recarrega ao voltar para a aba do painel (ex.: nova reserva feita agora há pouco)
  const estavaAtiva = useRef(active)
  useEffect(() => {
    if (active && !estavaAtiva.current && senha) {
      refetchDia()
      if (secao === 'financeiro') refetchMes()
    }
    estavaAtiva.current = active
  }, [active, senha, secao, refetchDia, refetchMes])

  if (!senha) return <PasswordScreen onAuth={setSenha} />

  function abrirDiaNaAgenda(novaData) {
    const d = new Date(novaData)
    d.setHours(0, 0, 0, 0)
    setDate(d)
    setSecao('dia')
  }

  return (
    <div className="min-h-[calc(100dvh-57px)] pt-6 pb-12 sm:pt-8 px-4">
      <div className="max-w-xl mx-auto">
        {/* ── Topo do Painel ── */}
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="font-display text-[1.75rem] leading-tight font-normal tracking-tight text-gray-900">
              Painel do Salão
            </h1>
            <p className="text-xs text-gray-500 mt-0.5">
              Acompanhe a agenda, os ganhos e suas clientes
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={atualizarTudo}
              aria-label="Atualizar dados"
              title="Atualizar dados"
              className="w-10 h-10 rounded-xl bg-white ring-1 ring-inset ring-gray-200
                hover:bg-gray-50 active:scale-95 text-gray-600 flex items-center justify-center transition"
            >
              <i className="ti ti-refresh text-base" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => { sairDaAgenda(senha); setSenha(null) }}
              className="h-10 px-3 rounded-xl bg-white ring-1 ring-inset ring-gray-200
                hover:bg-gray-50 active:scale-95 text-gray-600 text-xs font-semibold
                flex items-center gap-1.5 transition"
            >
              <i className="ti ti-logout text-sm" aria-hidden="true" />
              Sair
            </button>
          </div>
        </div>

        {/* ── Botões grandes de troca: Hoje & Agenda vs Financeiro do Mês ── */}
        <div
          role="tablist"
          aria-label="Seções do painel"
          className="grid grid-cols-2 gap-1.5 p-1.5 bg-gray-200/70 rounded-2xl mb-5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={secao === 'dia'}
            onClick={() => setSecao('dia')}
            className={`flex items-center justify-center gap-2 py-3 px-3 rounded-xl text-sm font-semibold
              transition-all active:scale-[0.98]
              ${secao === 'dia'
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
              }`}
          >
            <i
              className={`ti ti-cash text-lg ${secao === 'dia' ? 'text-brand-600' : ''}`}
              aria-hidden="true"
            />
            <span>Ganhos do Dia</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={secao === 'financeiro'}
            onClick={() => setSecao('financeiro')}
            className={`flex items-center justify-center gap-2 py-3 px-3 rounded-xl text-sm font-semibold
              transition-all active:scale-[0.98]
              ${secao === 'financeiro'
                ? 'bg-white text-gray-900 shadow-sm'
                : 'text-gray-600 hover:text-gray-900'
              }`}
          >
            <i
              className={`ti ti-chart-bar text-lg ${secao === 'financeiro' ? 'text-brand-600' : ''}`}
              aria-hidden="true"
            />
            <span>Financeiro do Mês</span>
          </button>
        </div>

        <ErrorBox className="mb-4">{errF}</ErrorBox>

        {secao === 'dia' ? (
          <VisaoDia
            senha={senha}
            date={date}
            onChangeDate={setDate}
            funcionarias={funcionarias}
            loadingFuncionarias={loadingF}
            agendamentosDia={agendamentosDia}
            canceladosDia={canceladosDia}
            loadingDia={loadingDia}
            errorDia={errDia}
            onRefresh={refetchDia}
          />
        ) : (
          <div className="space-y-5">
          <FinanceiroPeriodo senha={senha} />
          <FinanceiroMes
            ano={mesRef.ano}
            mes={mesRef.mes}
            onChangeMes={(ano, mes) => setMesRef({ ano, mes })}
            dados={dadosMes}
            loading={loadingMes}
            error={errMes}
            needsMigration={needsMigration}
            onRefresh={refetchMes}
            onOpenDateInAgenda={abrirDiaNaAgenda}
          />
          </div>
        )}
      </div>
    </div>
  )
}
