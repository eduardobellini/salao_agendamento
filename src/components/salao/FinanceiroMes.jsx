import { useState, useMemo, useEffect } from 'react'
import { MONTHS, DAYS, COR_MAP } from '../../lib/constants'
import { ErrorBox, Skeleton } from '../shared/UI'
import {
  formatBRL,
  formatDateCurta,
  formatDateLong,
  parseISODate,
  toLocalISODate,
  buildWhatsAppUrl,
} from './format'

export function FinanceiroMes({
  ano,
  mes,
  onChangeMes,
  dados,
  loading,
  error,
  needsMigration,
  onRefresh,
  onOpenDateInAgenda,
}) {
  const hoje = new Date()
  const anoAtual = hoje.getFullYear()
  const mesAtual = hoje.getMonth() + 1 // 1..12
  const isMesAtual = ano === anoAtual && mes === mesAtual
  const nomeMes = MONTHS[mes - 1]
  const nomeMesAnt = MONTHS[(mes + 10) % 12]

  const [diaSelecionado, setDiaSelecionado] = useState(null)

  useEffect(() => {
    setDiaSelecionado(null)
  }, [ano, mes])

  function mudarMes(delta) {
    let novoMes = mes + delta
    let novoAno = ano
    if (novoMes < 1) {
      novoMes = 12
      novoAno -= 1
    } else if (novoMes > 12) {
      novoMes = 1
      novoAno += 1
    }
    onChangeMes(novoAno, novoMes)
  }

  const porDia = dados?.por_dia ?? []
  const porFuncionaria = dados?.por_funcionaria ?? []
  const porServico = dados?.por_servico ?? []
  const clientesFieis = dados?.clientes_fieis ?? []

  // Maior faturamento diário para dimensionar as barras do gráfico e destacar o melhor dia
  const { maxDiaTotal, melhorDia } = useMemo(() => {
    let max = 0
    let best = null
    porDia.forEach(d => {
      const val = Number(d.total ?? 0)
      if (val > max) {
        max = val
        best = d
      }
    })
    return { maxDiaTotal: max, melhorDia: best }
  }, [porDia])

  const infoDiaAtivo = useMemo(() => {
    if (diaSelecionado) {
      return porDia.find(d => d.data === diaSelecionado) ?? null
    }
    const hojeIso = toLocalISODate(new Date())
    const dHoje = porDia.find(d => d.data === hojeIso && Number(d.qtd) > 0)
    return dHoje ?? melhorDia
  }, [diaSelecionado, porDia, melhorDia])

  const receitaTotal = Number(dados?.receita_total ?? 0)
  const receitaRealizada = Number(dados?.receita_realizada ?? 0)
  const receitaPrevista = Number(dados?.receita_prevista ?? 0)
  const receitaMesAnterior = Number(dados?.receita_mes_anterior ?? 0)
  const ticketMedio = Number(dados?.ticket_medio ?? 0)
  const diffMesAnterior = receitaTotal - receitaMesAnterior

  const maxFuncTotal = useMemo(
    () => Math.max(...porFuncionaria.map(f => Number(f.total ?? 0)), 1),
    [porFuncionaria]
  )

  return (
    <div className="space-y-5">
      {/* ── Seletor de Mês Simples ── */}
      <div className="bg-white rounded-2xl ring-1 ring-gray-900/5 p-3.5 shadow-soft">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => mudarMes(-1)}
            aria-label="Mês anterior"
            className="w-10 h-10 flex items-center justify-center rounded-xl ring-1 ring-inset ring-gray-200
              bg-white hover:bg-gray-50 active:scale-95 transition shrink-0"
          >
            <i className="ti ti-chevron-left text-lg text-gray-700" aria-hidden="true" />
          </button>

          <div className="text-center">
            <p className="font-display text-xl font-medium text-gray-900">
              {nomeMes} <span className="text-gray-400 tabular-nums">{ano}</span>
            </p>
            {!isMesAtual && (
              <button
                type="button"
                onClick={() => onChangeMes(anoAtual, mesAtual)}
                className="text-xs font-semibold text-brand-600 hover:text-brand-700 mt-0.5"
              >
                Voltar para o mês atual
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => mudarMes(1)}
            aria-label="Próximo mês"
            className="w-10 h-10 flex items-center justify-center rounded-xl ring-1 ring-inset ring-gray-200
              bg-white hover:bg-gray-50 active:scale-95 transition shrink-0"
          >
            <i className="ti ti-chevron-right text-lg text-gray-700" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Aviso amigável se faltar aplicar o SQL novo no Supabase */}
      {needsMigration && (
        <div className="bg-amber-50 ring-1 ring-inset ring-amber-200 rounded-2xl p-5 text-amber-950">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <i className="ti ti-alert-circle text-xl" aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-semibold text-base">
                Falta ativar o Financeiro do Mês no banco de dados
              </h3>
              <p className="text-sm text-amber-900/80 mt-1 leading-relaxed">
                Abra o <strong>SQL Editor</strong> no painel do Supabase e execute o arquivo{' '}
                <code className="bg-white/80 px-1.5 py-0.5 rounded text-xs font-mono">
                  supabase/migrations/20261221120000_painel_financeiro.sql
                </code>
                . Depois toque em tentar novamente.
              </p>
              <button
                type="button"
                onClick={onRefresh}
                className="mt-3 bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold px-4 py-2 rounded-xl transition"
              >
                Já executei, carregar agora
              </button>
            </div>
          </div>
        </div>
      )}

      <ErrorBox onRetry={onRefresh}>{error}</ErrorBox>

      {loading ? (
        <div className="space-y-4" role="status" aria-label="Carregando financeiro">
          <Skeleton className="h-52 rounded-[28px]" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-32 rounded-2xl" />
            <Skeleton className="h-32 rounded-2xl" />
            <Skeleton className="h-32 rounded-2xl" />
            <Skeleton className="h-32 rounded-2xl" />
          </div>
          <Skeleton className="h-56 rounded-2xl" />
        </div>
      ) : dados && !needsMigration ? (
        <>
          {/* ── 1. Grande Cartão de Ganhos do Mês ── */}
          <div className="bg-gradient-to-br from-brand-600 to-brand-800 text-white rounded-[28px] p-6 shadow-float">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-brand-100 text-sm font-medium">
                  Total do mês de {nomeMes}
                </p>
                <p className="font-display text-4xl sm:text-[2.75rem] leading-none font-medium tracking-tight tabular-nums mt-2">
                  {formatBRL(receitaTotal)}
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                <i className="ti ti-coin text-2xl text-white" aria-hidden="true" />
              </div>
            </div>

            {/* Comparação simples com o mês passado */}
            {receitaMesAnterior > 0 && (
              <div className="mt-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium bg-white/15 text-white px-3 py-1 rounded-full">
                  <i
                    className={`ti ti-${diffMesAnterior >= 0 ? 'trending-up' : 'trending-down'}`}
                    aria-hidden="true"
                  />
                  {diffMesAnterior >= 0
                    ? `${formatBRL(diffMesAnterior)} a mais que em ${nomeMesAnt}`
                    : `${formatBRL(Math.abs(diffMesAnterior))} a menos que em ${nomeMesAnt}`}
                </span>
              </div>
            )}

            {/* Divisão clara: o que já foi atendido vs o que ainda está agendado */}
            <div className="grid grid-cols-2 gap-2.5 mt-5 pt-4 border-t border-white/15">
              <div className="bg-white/10 rounded-2xl px-3.5 py-2.5">
                <p className="text-xs text-brand-100">Já atendido</p>
                <p className="font-semibold text-base tabular-nums mt-0.5">
                  {formatBRL(receitaRealizada)}
                </p>
              </div>
              <div className="bg-white/10 rounded-2xl px-3.5 py-2.5">
                <p className="text-xs text-brand-100">Ainda agendado</p>
                <p className="font-semibold text-base tabular-nums mt-0.5">
                  {formatBRL(receitaPrevista)}
                </p>
              </div>
            </div>

            {ticketMedio > 0 && (
              <div className="mt-3.5 pt-3 border-t border-white/10 flex items-center justify-between text-xs text-brand-100">
                <span>Valor médio por atendimento</span>
                <strong className="text-white font-semibold tabular-nums text-sm">
                  {formatBRL(ticketMedio)}
                </strong>
              </div>
            )}
          </div>

          {/* ── 2. Quatro Cartões Fáceis de Clientes e Agendamentos ── */}
          <div className="grid grid-cols-2 gap-3">
            <CardMetrica
              icon="calendar-check"
              corIcone="bg-brand-50 text-brand-600"
              valor={dados.total_agendamentos ?? 0}
              titulo="Agendamentos no mês"
              explicacao={
                Number(dados.total_cancelados) > 0
                  ? `Confirmados (${dados.total_cancelados} desmarcados)`
                  : 'Horários confirmados neste mês'
              }
            />

            <CardMetrica
              icon="users"
              corIcone="bg-teal-50 text-teal-700"
              valor={dados.clientes_unicos_mes ?? 0}
              titulo="Clientes no mês"
              explicacao={
                Number(dados.clientes_novos_mes) > 0
                  ? `Pessoas atendidas (${dados.clientes_novos_mes} novas)`
                  : 'Pessoas diferentes neste mês'
              }
            />

            <CardMetrica
              icon="user-check"
              corIcone="bg-amber-50 text-amber-700"
              valor={dados.clientes_ativos ?? 0}
              titulo="Clientes ativas"
              explicacao="Vieram ao salão nos últimos 60 dias"
            />

            <CardMetrica
              icon="heart"
              corIcone="bg-pink-50 text-pink-700"
              valor={dados.clientes_recorrentes_total ?? 0}
              titulo="Clientes recorrentes"
              explicacao={
                Number(dados.clientes_recorrentes_mes) > 0
                  ? `Fiéis que voltaram (${dados.clientes_recorrentes_mes} neste mês)`
                  : 'Já vieram 2 vezes ou mais'
              }
            />
          </div>

          {/* ── 3. Gráfico Simples: Movimento Dia a Dia ── */}
          <section className="bg-white rounded-[24px] ring-1 ring-gray-900/5 p-5 shadow-soft">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-lg font-medium text-gray-900">
                  Ganhos dia a dia
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Toque em qualquer barra para ver quanto entrou naquele dia.
                </p>
              </div>
              {melhorDia && maxDiaTotal > 0 && (
                <div className="bg-brand-50 text-brand-800 px-3 py-1.5 rounded-xl text-right shrink-0">
                  <p className="text-[11px] font-medium text-brand-600">Melhor dia</p>
                  <p className="text-xs font-bold tabular-nums">
                    Dia {melhorDia.dia} · {formatBRL(melhorDia.total)}
                  </p>
                </div>
              )}
            </div>

            {maxDiaTotal === 0 ? (
              <div className="bg-gray-50 rounded-2xl py-8 px-4 text-center">
                <p className="text-sm font-medium text-gray-600">
                  Ainda não há agendamentos registrados em {nomeMes}.
                </p>
              </div>
            ) : (
              <>
                {/* Barras do mês */}
                <div
                  className="flex items-end gap-1 h-32 pt-4 pb-1 px-1"
                  role="group"
                  aria-label={`Ganhos diários de ${nomeMes}`}
                >
                  {porDia.map(d => {
                    const val = Number(d.total ?? 0)
                    const pct = maxDiaTotal > 0 ? Math.max((val / maxDiaTotal) * 100, val > 0 ? 12 : 4) : 4
                    const selecionado = infoDiaAtivo?.data === d.data
                    return (
                      <button
                        key={d.data}
                        type="button"
                        onClick={() => setDiaSelecionado(d.data)}
                        aria-label={`Dia ${d.dia}: ${formatBRL(val)}, ${d.qtd} agendamentos`}
                        className="flex-1 h-full flex flex-col items-center justify-end group focus:outline-none"
                      >
                        <div
                          style={{ height: `${pct}%` }}
                          className={`w-full rounded-t-md transition-all duration-200 ${
                            selecionado
                              ? 'bg-brand-600 ring-2 ring-brand-300'
                              : val > 0
                              ? 'bg-brand-300 group-hover:bg-brand-400'
                              : 'bg-gray-200/70'
                          }`}
                        />
                      </button>
                    )
                  })}
                </div>

                {/* Legenda simples dos dias */}
                <div className="flex justify-between text-[11px] text-gray-400 tabular-nums px-1 mb-3">
                  <span>Dia 1</span>
                  <span>Dia 10</span>
                  <span>Dia 20</span>
                  <span>Dia {porDia.length}</span>
                </div>

                {/* Resumo do dia tocado */}
                {infoDiaAtivo && (
                  <div className="bg-gray-50 rounded-2xl p-3.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-gray-500 font-medium">
                        {formatDateLong(parseISODate(infoDiaAtivo.data))}
                      </p>
                      <p className="text-sm font-bold text-gray-900 tabular-nums mt-0.5">
                        {formatBRL(infoDiaAtivo.total)}{' '}
                        <span className="font-normal text-gray-500">
                          · {infoDiaAtivo.qtd}{' '}
                          {Number(infoDiaAtivo.qtd) === 1 ? 'cliente' : 'clientes'}
                        </span>
                      </p>
                    </div>
                    {onOpenDateInAgenda && (
                      <button
                        type="button"
                        onClick={() => onOpenDateInAgenda(parseISODate(infoDiaAtivo.data))}
                        className="text-xs font-semibold text-brand-700 bg-brand-50 hover:bg-brand-100
                          px-3 py-2 rounded-xl transition shrink-0 flex items-center gap-1"
                      >
                        Ver dia
                        <i className="ti ti-arrow-right text-xs" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
          </section>

          {/* ── 4. Ganhos por Profissional no Mês ── */}
          <section className="bg-white rounded-[24px] ring-1 ring-gray-900/5 p-5 shadow-soft">
            <h2 className="font-display text-lg font-medium text-gray-900 mb-0.5">
              Ganhos por profissional
            </h2>
            <p className="text-xs text-gray-500 mb-4">
              Quanto cada profissional gerou em {nomeMes}.
            </p>

            <div className="space-y-3.5">
              {porFuncionaria.map(f => {
                const cor = COR_MAP[f.cor] ?? COR_MAP.teal
                const val = Number(f.total ?? 0)
                const pct = receitaTotal > 0 ? Math.round((val / receitaTotal) * 100) : 0
                const larguraBarra = val > 0 ? Math.max((val / maxFuncTotal) * 100, 6) : 0

                return (
                  <div key={f.id}>
                    <div className="flex items-center justify-between gap-3 mb-1.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-9 h-9 rounded-xl flex items-center justify-center font-display text-sm font-medium shrink-0
                            ${cor.bg} ${cor.text}`}
                          aria-hidden="true"
                        >
                          {f.initials}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-gray-900 truncate">{f.nome}</p>
                          <p className="text-xs text-gray-500 tabular-nums">
                            {f.qtd} {Number(f.qtd) === 1 ? 'atendimento' : 'atendimentos'}
                            {pct > 0 ? ` · ${pct}% do salão` : ''}
                          </p>
                        </div>
                      </div>
                      <p className="font-display text-lg font-medium text-gray-900 tabular-nums shrink-0">
                        {formatBRL(val)}
                      </p>
                    </div>
                    <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                      <div
                        style={{ width: `${larguraBarra}%` }}
                        className="h-full rounded-full bg-brand-500 transition-all duration-500"
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* ── 5. Serviços Mais Pedidos no Mês ── */}
          {porServico.length > 0 && (
            <section className="bg-white rounded-[24px] ring-1 ring-gray-900/5 p-5 shadow-soft">
              <h2 className="font-display text-lg font-medium text-gray-900 mb-0.5">
                Serviços que mais saíram
              </h2>
              <p className="text-xs text-gray-500 mb-4">
                Os serviços mais feitos no salão em {nomeMes}.
              </p>

              <div className="divide-y divide-gray-100">
                {porServico.map((s, idx) => (
                  <div key={s.id ?? idx} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
                        <i className={`ti ti-${s.icone || 'scissors'}`} aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-900 truncate">{s.nome}</p>
                        <p className="text-xs text-gray-500 tabular-nums">
                          Feito {s.qtd} {Number(s.qtd) === 1 ? 'vez' : 'vezes'} no mês
                        </p>
                      </div>
                    </div>
                    <p className="text-sm font-bold text-gray-900 tabular-nums shrink-0">
                      {formatBRL(s.total)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ── 6. Clientes Fiéis & Recorrentes ── */}
          <section className="bg-white rounded-[24px] ring-1 ring-gray-900/5 p-5 shadow-soft">
            <h2 className="font-display text-lg font-medium text-gray-900 mb-0.5">
              Clientes mais frequentes
            </h2>
            <p className="text-xs text-gray-500 mb-4">
              Suas clientes ativas e recorrentes — toque no WhatsApp para enviar mensagem.
            </p>

            {clientesFieis.length === 0 ? (
              <p className="text-sm text-gray-500 bg-gray-50 rounded-xl p-4 text-center">
                As clientes aparecerão aqui conforme os agendamentos forem realizados.
              </p>
            ) : (
              <div className="divide-y divide-gray-100">
                {clientesFieis.map((c, idx) => {
                  const visitas = Number(c.total_visitas ?? 0)
                  const dtUltima = c.ultima_visita ? parseISODate(c.ultima_visita) : null
                  return (
                    <div
                      key={`${c.phone}-${idx}`}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-semibold text-gray-900 truncate">
                            {c.nome}
                          </p>
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums ${
                              visitas >= 2
                                ? 'bg-brand-50 text-brand-700'
                                : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {visitas} {visitas === 1 ? 'visita' : 'visitas'}
                          </span>
                        </div>
                        <p className="text-xs text-gray-500 tabular-nums mt-0.5">
                          Total já gasto: <strong className="text-gray-700">{formatBRL(c.total_gasto)}</strong>
                          {dtUltima && (
                            <span>
                              {' · '}Última: {DAYS[dtUltima.getDay()]} {formatDateCurta(c.ultima_visita)}
                            </span>
                          )}
                        </p>
                      </div>

                      <a
                        href={buildWhatsAppUrl(c.phone)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Conversar com ${c.nome} no WhatsApp`}
                        className="w-9 h-9 rounded-xl bg-brand-50 hover:bg-brand-500 text-brand-600 hover:text-white
                          flex items-center justify-center shrink-0 transition-colors"
                      >
                        <i className="ti ti-brand-whatsapp text-lg" aria-hidden="true" />
                      </a>
                    </div>
                  )
                })}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}

function CardMetrica({ icon, corIcone, valor, titulo, explicacao }) {
  return (
    <div className="bg-white rounded-[22px] ring-1 ring-gray-900/5 p-4 shadow-soft flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className={`w-9 h-9 rounded-xl flex items-center justify-center ${corIcone}`}>
          <i className={`ti ti-${icon} text-lg`} aria-hidden="true" />
        </span>
      </div>
      <div>
        <p className="font-display text-3xl font-medium tracking-tight text-gray-900 tabular-nums leading-none">
          {valor}
        </p>
        <p className="text-sm font-semibold text-gray-800 mt-1.5 leading-snug">{titulo}</p>
        <p className="text-xs text-gray-500 mt-0.5 leading-snug">{explicacao}</p>
      </div>
    </div>
  )
}
