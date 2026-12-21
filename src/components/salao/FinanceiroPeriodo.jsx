import { useState } from 'react'
import { MONTHS, COR_MAP } from '../../lib/constants'
import { buscarFinanceiroPeriodo } from '../../hooks/useAgendamento'
import { ErrorBox, Spinner } from '../shared/UI'
import { formatBRL, parseISODate, toLocalISODate } from './format'

function dataBR(iso) {
  const d = parseISODate(iso)
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
}

function nomeMes(chave) {
  const [ano, mes] = chave.split('-').map(Number)
  return `${MONTHS[mes - 1]} de ${ano}`
}

// Atalhos de período. Cada um devolve [início, fim] em ISO.
function atalhos() {
  const hoje = new Date()
  const iso = toLocalISODate
  const diasAtras = n => {
    const d = new Date(hoje)
    d.setDate(d.getDate() - n)
    return d
  }
  return [
    { label: 'Hoje', range: [iso(hoje), iso(hoje)] },
    { label: 'Últimos 7 dias', range: [iso(diasAtras(6)), iso(hoje)] },
    { label: 'Últimos 30 dias', range: [iso(diasAtras(29)), iso(hoje)] },
    { label: 'Este ano', range: [`${hoje.getFullYear()}-01-01`, iso(hoje)] },
    { label: 'Ano passado até hoje', range: [`${hoje.getFullYear() - 1}-01-01`, iso(hoje)] },
  ]
}

export function FinanceiroPeriodo({ senha }) {
  const hojeIso = toLocalISODate(new Date())
  const [inicio, setInicio] = useState(`${hojeIso.slice(0, 8)}01`)
  const [fim, setFim] = useState(hojeIso)
  const [dados, setDados] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const periodoValido = Boolean(inicio && fim && inicio <= fim)

  async function calcular(ini = inicio, f = fim) {
    if (!ini || !f || ini > f) {
      setError('A data final deve ser igual ou posterior à inicial.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      setDados(await buscarFinanceiroPeriodo(senha, ini, f))
    } catch (e) {
      setDados(null)
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  function usarAtalho([ini, f]) {
    setInicio(ini)
    setFim(f)
    calcular(ini, f)
  }

  const total = Number(dados?.receita_total ?? 0)
  const prevista = Number(dados?.receita_prevista ?? 0)
  const porMes = dados?.por_mes ?? []
  const porFuncionaria = dados?.por_funcionaria ?? []
  const porServico = dados?.por_servico ?? []
  const maxMes = Math.max(...porMes.map(m => Number(m.total ?? 0)), 1)

  const campo = `w-full bg-white rounded-xl ring-1 ring-inset ring-gray-300 px-3 py-2.5 text-gray-900
    tabular-nums focus:ring-2 focus:ring-brand-500 outline-none transition`

  return (
    <section className="bg-white rounded-3xl ring-1 ring-gray-900/5 p-5 shadow-soft">
      <h2 className="font-display text-lg font-normal text-gray-900 mb-0.5">
        Faturamento por período
      </h2>
      <p className="text-xs text-gray-500 mb-4">
        Escolha as datas para somar tudo o que foi agendado entre elas.
      </p>

      <form
        onSubmit={e => {
          e.preventDefault()
          calcular()
        }}
        className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      >
        <label className="block">
          <span className="block text-xs font-semibold text-gray-700 mb-1">De</span>
          <input
            type="date"
            value={inicio}
            max={fim || undefined}
            onChange={e => setInicio(e.target.value)}
            className={campo}
          />
        </label>
        <label className="block">
          <span className="block text-xs font-semibold text-gray-700 mb-1">Até</span>
          <input
            type="date"
            value={fim}
            min={inicio || undefined}
            onChange={e => setFim(e.target.value)}
            className={campo}
          />
        </label>
        <button
          type="submit"
          disabled={!periodoValido || loading}
          className="col-span-2 sm:col-span-1 min-h-[46px] px-5 rounded-xl bg-brand-500 hover:bg-brand-700
            disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed
            text-white font-bold transition-colors active:scale-[0.98] flex items-center justify-center gap-2"
        >
          {loading ? <Spinner size="sm" color="white" /> : 'Ver faturamento'}
        </button>
      </form>

      <div className="flex flex-wrap gap-2 mt-3">
        {atalhos().map(a => (
          <button
            key={a.label}
            type="button"
            onClick={() => usarAtalho(a.range)}
            disabled={loading}
            className="min-h-[36px] px-3 rounded-lg text-xs font-semibold text-brand-600 bg-brand-100
              hover:bg-brand-200 transition-colors disabled:opacity-60"
          >
            {a.label}
          </button>
        ))}
      </div>

      <ErrorBox className="mt-4">{error}</ErrorBox>

      {dados && !error && (
        <div className="mt-5 pt-5 border-t border-gray-200" aria-live="polite">
          <p className="text-xs text-gray-500 tabular-nums">
            {dados.inicio === dados.fim
              ? dataBR(dados.inicio)
              : `${dataBR(dados.inicio)} a ${dataBR(dados.fim)}`}
          </p>
          <p className="font-sans text-4xl font-semibold tracking-tight text-gray-900 tabular-nums leading-none mt-1.5">
            {formatBRL(total)}
          </p>

          {dados.total_agendamentos === 0 ? (
            <p className="text-sm text-gray-500 mt-3">
              Nenhum atendimento agendado neste período.
            </p>
          ) : (
            <>
              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-3 mt-4 text-sm">
                <Item rotulo="Já atendido" valor={formatBRL(dados.receita_realizada)} />
                <Item rotulo="Ainda por atender" valor={formatBRL(prevista)} />
                <Item rotulo="Atendimentos" valor={dados.total_agendamentos} />
                <Item rotulo="Média por atendimento" valor={formatBRL(dados.ticket_medio)} />
              </dl>
              {dados.total_cancelados > 0 && (
                <p className="text-xs text-gray-500 mt-3 tabular-nums">
                  {dados.total_cancelados}{' '}
                  {dados.total_cancelados === 1 ? 'cancelamento' : 'cancelamentos'} no período, fora da soma.
                </p>
              )}

              {porMes.length > 1 && (
                <div className="mt-5">
                  <h3 className="text-sm font-semibold text-gray-700 mb-2.5">Mês a mês</h3>
                  <div className="space-y-2.5">
                    {porMes.map(m => (
                      <div key={m.mes}>
                        <div className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="text-gray-700">{nomeMes(m.mes)}</span>
                          <span className="font-semibold text-gray-900 tabular-nums">{formatBRL(m.total)}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden mt-1">
                          <div
                            style={{ width: `${Math.max((Number(m.total) / maxMes) * 100, 2)}%` }}
                            className="h-full rounded-full bg-brand-500"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-5 sm:grid-cols-2 mt-5">
                <div>
                  <h3 className="text-sm font-semibold text-gray-700 mb-2">Por profissional</h3>
                  <ul className="divide-y divide-gray-100">
                    {porFuncionaria.map(f => {
                      const cor = COR_MAP[f.cor] ?? COR_MAP.teal
                      return (
                        <li key={f.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                          <span className="flex items-center gap-2 min-w-0">
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${cor.dot}`} aria-hidden="true" />
                            <span className="text-gray-900 truncate">{f.nome}</span>
                            <span className="text-xs text-gray-500 tabular-nums shrink-0">({f.qtd})</span>
                          </span>
                          <span className="font-semibold text-gray-900 tabular-nums shrink-0">{formatBRL(f.total)}</span>
                        </li>
                      )
                    })}
                  </ul>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-gray-700 mb-2">Por serviço</h3>
                  <ul className="divide-y divide-gray-100">
                    {porServico.map(s => (
                      <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-gray-900 truncate">{s.nome}</span>
                          <span className="text-xs text-gray-500 tabular-nums shrink-0">({s.qtd})</span>
                        </span>
                        <span className="font-semibold text-gray-900 tabular-nums shrink-0">{formatBRL(s.total)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}

function Item({ rotulo, valor }) {
  return (
    <div>
      <dt className="text-xs text-gray-500">{rotulo}</dt>
      <dd className="font-semibold text-gray-900 tabular-nums mt-0.5">{valor}</dd>
    </div>
  )
}
