import { useState, useMemo } from 'react'
import { HOURS, COR_MAP } from '../../lib/constants'
import {
  getServicosDoAgendamento,
  getValorDoAgendamento,
  somaDuracao,
  cancelarAgendamentoSalao,
} from '../../hooks/useAgendamento'
import { Modal, ErrorBox, Skeleton, SkeletonList, Spinner } from '../shared/UI'
import {
  toLocalISODate,
  parseISODate,
  formatBRL,
  formatDateLong,
  formatPhoneDisplay,
  buildWhatsAppUrl,
} from './format'

const emMinutos = hhmm => {
  const [h, m] = (hhmm ?? '00:00').split(':').map(Number)
  return h * 60 + m
}

function getDiaOffsetISO(offset) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return toLocalISODate(d)
}

// ─── Modal de detalhes do atendimento ─────────────────────────────────────────

function AgendamentoDetalheModal({ ag, senha, onClose, onCanceled }) {
  const [confirmandoCancel, setConfirmandoCancel] = useState(false)
  const [loadingCancel, setLoadingCancel] = useState(false)
  const [errCancel, setErrCancel] = useState(null)

  if (!ag) return null

  const rawPhone = ag.cliente_phone ?? ''
  const servicosAg = getServicosDoAgendamento(ag)
  const duracaoTotal = ag.duracao_min ?? somaDuracao(servicosAg)
  const valorTotal = getValorDoAgendamento(ag)
  const nomesServicos = servicosAg.map(s => s.nome).join(', ')
  const visitas = Number(ag.total_visitas_cliente ?? 0)
  const dt = parseISODate(ag.data)

  const msgText =
    `Olá ${ag.cliente_nome}! Confirmando seu horário no Mediterrâneo Studio de Beleza:\n` +
    `${servicosAg.length > 1 ? 'Serviços' : 'Serviço'}: ${nomesServicos}\n` +
    `Profissional: ${ag.funcionarias?.nome}\n` +
    `Data: ${formatDateLong(dt)} às ${ag.hora?.slice(0, 5)}\n` +
    `Valor estimado: ${formatBRL(valorTotal)}\n\n` +
    `Estamos te aguardando!`

  const waUrl = buildWhatsAppUrl(rawPhone, msgText)

  async function confirmarDesmarcar() {
    setLoadingCancel(true)
    setErrCancel(null)
    try {
      await cancelarAgendamentoSalao(senha, ag.id)
      setConfirmandoCancel(false)
      onCanceled()
      onClose()
    } catch (e) {
      setErrCancel(e.message)
    } finally {
      setLoadingCancel(false)
    }
  }

  return (
    <Modal open title={ag.cliente_nome} onClose={onClose}>
      <div className="flex flex-col gap-3.5">
        {visitas > 0 && (
          <div>
            {visitas >= 2 ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-brand-50 text-brand-700 px-3 py-1 rounded-full">
                <i className="ti ti-heart text-xs" aria-hidden="true" />
                Cliente fiel · {visitas} agendamentos no salão
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-50 text-amber-800 px-3 py-1 rounded-full">
                <i className="ti ti-sparkles text-xs" aria-hidden="true" />
                Primeira vez no salão
              </span>
            )}
          </div>
        )}

        {/* Destaque do valor deste atendimento */}
        <div className="bg-brand-50 rounded-2xl px-4 py-3.5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-brand-700">Valor do atendimento</p>
            <p className="text-xs text-gray-500 mt-0.5">{duracaoTotal} minutos previstos</p>
          </div>
          <p className="font-sans text-2xl font-semibold text-gray-900 tabular-nums">
            {formatBRL(valorTotal)}
          </p>
        </div>

        <InfoRow icon="scissors" label={servicosAg.length > 1 ? 'Serviços escolhidos' : 'Serviço escolhido'}>
          <div className="space-y-1 mt-0.5">
            {servicosAg.map((s, idx) => (
              <div key={s.id ?? idx} className="flex items-baseline justify-between gap-3">
                <p className="font-semibold text-gray-900 text-sm">{s.nome}</p>
                {s.preco != null && (
                  <span className="text-xs text-gray-500 tabular-nums">{formatBRL(s.preco)}</span>
                )}
              </div>
            ))}
          </div>
        </InfoRow>

        <InfoRow icon="clock" label="Data e horário">
          <p className="font-semibold text-gray-900 text-sm tabular-nums">
            {ag.hora?.slice(0, 5)} · {formatDateLong(dt)}
          </p>
        </InfoRow>

        <InfoRow icon="user-circle" label="Profissional">
          <p className="font-semibold text-gray-900 text-sm">{ag.funcionarias?.nome}</p>
        </InfoRow>

        <InfoRow icon="brand-whatsapp" label="WhatsApp da cliente">
          <p className="font-semibold text-gray-900 text-sm tabular-nums">
            {formatPhoneDisplay(rawPhone)}
          </p>
        </InfoRow>

        <a
          href={waUrl}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-2 w-full bg-brand-500
            hover:bg-brand-600 active:scale-[0.98] text-white font-semibold py-3.5 rounded-2xl shadow-brand
            transition-all mt-1"
        >
          <i className="ti ti-brand-whatsapp text-lg" aria-hidden="true" />
          Chamar cliente no WhatsApp
        </a>

        {/* Desmarcar horário pelo salão */}
        {!confirmandoCancel ? (
          <button
            type="button"
            onClick={() => { setConfirmandoCancel(true); setErrCancel(null) }}
            className="w-full text-sm font-medium text-gray-500 hover:text-red-700 hover:bg-red-50
              py-2.5 rounded-xl transition-colors flex items-center justify-center gap-1.5"
          >
            <i className="ti ti-calendar-x" aria-hidden="true" />
            Desmarcar e liberar este horário
          </button>
        ) : (
          <div className="bg-red-50 rounded-2xl p-4 animate-fadein">
            <p className="text-sm font-medium text-red-900 mb-3">
              Tem certeza que deseja desmarcar o horário de <strong>{ag.cliente_nome}</strong>? O horário ficará livre novamente.
            </p>
            {errCancel && (
              <p role="alert" className="text-xs text-red-700 mb-3 flex items-center gap-1.5">
                <i className="ti ti-alert-circle" aria-hidden="true" />
                {errCancel}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmandoCancel(false)}
                disabled={loadingCancel}
                className="flex-1 bg-white ring-1 ring-inset ring-gray-200 text-gray-700 font-medium
                  py-2.5 rounded-xl hover:bg-gray-50 text-sm transition"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={confirmarDesmarcar}
                disabled={loadingCancel}
                className="flex-1 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold
                  py-2.5 rounded-xl text-sm transition flex items-center justify-center"
              >
                {loadingCancel ? <Spinner size="sm" color="white" /> : 'Sim, desmarcar'}
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

function InfoRow({ icon, label, children }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-9 h-9 bg-gray-100 rounded-xl flex items-center justify-center shrink-0">
        <i className={`ti ti-${icon} text-gray-600`} aria-hidden="true" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs text-gray-500 font-medium mb-0.5">{label}</p>
        {children}
      </div>
    </div>
  )
}

// ─── Grade de horários (quando filtra uma profissional específica) ───────────

function GradeHorariosProfissional({ agendamentos, onSelect }) {
  const ocupacao = {}
  agendamentos.forEach(ag => {
    const inicioStr = ag.hora?.slice(0, 5)
    const inicio = emMinutos(inicioStr)
    const duracao = ag.duracao_min || somaDuracao(getServicosDoAgendamento(ag)) || 60
    HOURS.forEach(h => {
      const t = emMinutos(h)
      if (t >= inicio && t < inicio + duracao) {
        ocupacao[h] = { ag, inicioStr, duracao, isStart: h === inicioStr }
      }
    })
  })

  return (
    <div className="divide-y divide-gray-100">
      {HOURS.map(h => {
        const slot = ocupacao[h]
        return (
          <div key={h} className="flex items-center gap-3 py-2.5">
            <span className="text-xs font-medium tabular-nums text-gray-400 w-11 shrink-0 text-right">
              {h}
            </span>
            <div className="w-px h-5 bg-gray-200 shrink-0" />
            {slot ? (
              slot.isStart ? (
                <button
                  type="button"
                  onClick={() => onSelect(slot.ag)}
                  className="flex-1 bg-brand-50 ring-1 ring-inset ring-brand-200 rounded-xl
                    px-3.5 py-2.5 text-left hover:bg-brand-100/70 transition-colors
                    flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900 truncate">
                      {slot.ag.cliente_nome}
                    </p>
                    <p className="text-xs text-brand-700 mt-0.5 truncate">
                      {getServicosDoAgendamento(slot.ag).map(s => s.nome).join(' + ')}
                      {' · '}{slot.duracao} min
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-brand-700 tabular-nums shrink-0">
                    {formatBRL(getValorDoAgendamento(slot.ag))}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onSelect(slot.ag)}
                  className="flex-1 border border-dashed border-brand-200 rounded-xl
                    px-3.5 py-2 text-left text-xs text-brand-600 hover:bg-brand-50 transition-colors"
                >
                  Continuação do atendimento — {slot.ag.cliente_nome}
                </button>
              )
            ) : (
              <div className="flex-1 px-3 py-1.5 flex items-center">
                <span className="text-xs text-gray-400">Horário livre</span>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ─── Lista simples de todas as clientes do dia ────────────────────────────────

function ListaClientesDia({ agendamentos, isToday, mostrarProfissional, onSelect }) {
  const agoraMin = useMemo(() => {
    const t = new Date()
    return t.getHours() * 60 + t.getMinutes()
  }, [])

  if (agendamentos.length === 0) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-gray-200 px-6 py-10 text-center bg-white/60">
        <div className="w-12 h-12 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-3">
          <i className="ti ti-calendar-off text-xl text-gray-500" aria-hidden="true" />
        </div>
        <p className="font-display text-lg font-normal text-gray-900 mb-1">
          Nenhuma cliente marcada neste dia
        </p>
        <p className="text-sm text-gray-500 max-w-[34ch] mx-auto">
          Assim que alguém agendar, os nomes e o valor previsto aparecem aqui automaticamente.
        </p>
      </div>
    )
  }

  const somaTotal = agendamentos.reduce((acc, ag) => acc + getValorDoAgendamento(ag), 0)

  return (
    <div className="flex flex-col gap-2.5">
      {agendamentos.map(ag => {
        const servicosAg = getServicosDoAgendamento(ag)
        const duracao = ag.duracao_min || somaDuracao(servicosAg) || 60
        const valor = getValorDoAgendamento(ag)
        const cor = COR_MAP[ag.funcionarias?.cor] ?? COR_MAP.teal
        const horaStr = ag.hora?.slice(0, 5) ?? ''
        const iniMin = emMinutos(horaStr)
        const jaPassou = isToday && iniMin + duracao <= agoraMin
        const emAndamento = isToday && iniMin <= agoraMin && agoraMin < iniMin + duracao
        const visitas = Number(ag.total_visitas_cliente ?? 0)

        return (
          <button
            key={ag.id}
            type="button"
            onClick={() => onSelect(ag)}
            className={`w-full bg-white rounded-2xl ring-1 p-4 text-left shadow-soft
              hover:ring-brand-300 active:scale-[0.99] transition-all flex items-center gap-3.5
              ${emAndamento
                ? 'ring-2 ring-brand-500 bg-brand-50/40'
                : 'ring-gray-900/5'
              } ${jaPassou ? 'opacity-75' : ''}`}
          >
            {/* Coluna de horário */}
            <div className="w-16 shrink-0 rounded-xl bg-gray-100 py-2.5 px-2 text-center">
              <p className="text-sm font-bold text-gray-900 tabular-nums leading-none">
                {horaStr}
              </p>
              <p className="text-[11px] text-gray-500 tabular-nums mt-1">
                {duracao} min
              </p>
            </div>

            {/* Dados da cliente e serviços */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold text-gray-900 leading-snug truncate">
                  {ag.cliente_nome}
                </p>
                {emAndamento && (
                  <span className="text-[11px] font-semibold bg-brand-500 text-white px-2 py-0.5 rounded-full">
                    Agora
                  </span>
                )}
                {!emAndamento && visitas >= 2 && (
                  <span className="text-[11px] font-medium bg-brand-50 text-brand-700 px-2 py-0.5 rounded-full">
                    Cliente fiel
                  </span>
                )}
              </div>

              <p className="text-sm text-gray-600 mt-0.5 truncate">
                {servicosAg.map(s => s.nome).join(' + ')}
              </p>

              {mostrarProfissional && ag.funcionarias && (
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span
                    className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold
                      ${cor.bg} ${cor.text}`}
                    aria-hidden="true"
                  >
                    {ag.funcionarias.initials}
                  </span>
                  <span className="text-xs text-gray-500">
                    com <strong className="font-medium text-gray-700">{ag.funcionarias.nome}</strong>
                  </span>
                </div>
              )}
            </div>

            {/* Valor */}
            <div className="text-right shrink-0">
              <p className="font-sans text-lg font-semibold text-brand-700 tabular-nums leading-tight">
                {formatBRL(valor)}
              </p>
              <span className="text-[11px] text-gray-400 inline-flex items-center gap-0.5 mt-0.5">
                Detalhes
                <i className="ti ti-chevron-right text-xs" aria-hidden="true" />
              </span>
            </div>
          </button>
        )
      })}

      {/* Rodapé com soma estilo caderno */}
      <div className="bg-brand-50/80 ring-1 ring-inset ring-brand-200/70 rounded-2xl px-4 py-3.5 mt-1 flex items-center justify-between">
        <span className="text-sm font-medium text-brand-800">
          Soma {agendamentos.length === 1 ? 'deste atendimento' : `dos ${agendamentos.length} atendimentos`}
        </span>
        <span className="font-sans text-xl font-semibold text-brand-800 tabular-nums">
          {formatBRL(somaTotal)}
        </span>
      </div>
    </div>
  )
}

// ─── Componente Principal: Visão do Dia ───────────────────────────────────────

export function VisaoDia({
  senha,
  date,
  onChangeDate,
  funcionarias,
  loadingFuncionarias,
  agendamentosDia,
  canceladosDia,
  loadingDia,
  errorDia,
  onRefresh,
}) {
  // 'todas' mostra o salão inteiro somado; ou o UUID de uma profissional
  const [filtroProf, setFiltroProf] = useState('todas')
  const [modoVisual, setModoVisual] = useState('lista') // 'lista' | 'horarios'
  const [selectedAg, setSelectedAg] = useState(null)

  const isoDate = toLocalISODate(date)
  const hojeIso = getDiaOffsetISO(0)
  const ontemIso = getDiaOffsetISO(-1)
  const amanhaIso = getDiaOffsetISO(1)

  const isToday = isoDate === hojeIso
  const isPast = isoDate < hojeIso

  function shiftDay(delta) {
    const d = new Date(date)
    d.setDate(d.getDate() + delta)
    onChangeDate(d)
  }

  function jumpToISO(iso) {
    if (!iso) return
    onChangeDate(parseISODate(iso))
  }

  // Cálculos do salão inteiro no dia
  const resumoSalao = useMemo(() => {
    const t = new Date()
    const agoraMin = t.getHours() * 60 + t.getMinutes()
    let total = 0
    let jaEntrou = 0
    let faltaEntrar = 0
    let totalServicos = 0
    const porFunc = {}

    agendamentosDia.forEach(ag => {
      const val = getValorDoAgendamento(ag)
      const servs = getServicosDoAgendamento(ag)
      const dur = ag.duracao_min || somaDuracao(servs) || 60
      const ini = emMinutos(ag.hora?.slice(0, 5))

      total += val
      totalServicos += Math.max(servs.length, 1)

      if (isPast || (isToday && ini + dur <= agoraMin)) {
        jaEntrou += val
      } else {
        faltaEntrar += val
      }

      const fId = ag.funcionaria_id ?? ag.funcionarias?.id
      if (fId) {
        if (!porFunc[fId]) porFunc[fId] = { qtd: 0, total: 0 }
        porFunc[fId].qtd += 1
        porFunc[fId].total += val
      }
    })

    return { total, jaEntrou, faltaEntrar, totalServicos, porFunc }
  }, [agendamentosDia, isToday, isPast])

  // Agendamentos filtrados conforme escolha (Salão todo ou 1 profissional)
  const agendamentosFiltrados = useMemo(() => {
    if (filtroProf === 'todas') return agendamentosDia
    return agendamentosDia.filter(
      ag => (ag.funcionaria_id ?? ag.funcionarias?.id) === filtroProf
    )
  }, [agendamentosDia, filtroProf])

  const funcionariaSelecionada = useMemo(
    () => funcionarias.find(f => f.id === filtroProf) ?? null,
    [funcionarias, filtroProf]
  )

  const totalExibido = useMemo(
    () => agendamentosFiltrados.reduce((acc, ag) => acc + getValorDoAgendamento(ag), 0),
    [agendamentosFiltrados]
  )

  // Próxima cliente
  const proximoAg = useMemo(() => {
    if (agendamentosFiltrados.length === 0) return null
    if (!isToday) return agendamentosFiltrados[0]
    const t = new Date()
    const agoraMin = t.getHours() * 60 + t.getMinutes()
    return (
      agendamentosFiltrados.find(ag => emMinutos(ag.hora?.slice(0, 5)) >= agoraMin) ?? null
    )
  }, [agendamentosFiltrados, isToday])

  const tituloData = isToday
    ? `Hoje · ${formatDateLong(date)}`
    : isoDate === amanhaIso
    ? `Amanhã · ${formatDateLong(date)}`
    : isoDate === ontemIso
    ? `Ontem · ${formatDateLong(date)}`
    : formatDateLong(date)

  const rotuloGanho = funcionariaSelecionada
    ? `Ganhos de ${funcionariaSelecionada.nome.split(' ')[0]} neste dia`
    : isToday
    ? 'Quanto o salão ganha hoje'
    : isPast
    ? 'Quanto o salão fez neste dia'
    : 'Quanto já está marcado para este dia'

  return (
    <div className="space-y-5">
      {/* ── Escolha rápida do dia ── */}
      <div className="bg-white rounded-2xl ring-1 ring-gray-900/5 p-3.5 shadow-soft">
        <div className="flex items-center justify-between gap-2 mb-3">
          <button
            type="button"
            onClick={() => shiftDay(-1)}
            aria-label="Dia anterior"
            className="w-10 h-10 flex items-center justify-center rounded-xl ring-1 ring-inset ring-gray-200
              bg-white hover:bg-gray-50 active:scale-95 transition shrink-0"
          >
            <i className="ti ti-chevron-left text-lg text-gray-700" aria-hidden="true" />
          </button>

          <div className="text-center min-w-0 flex-1">
            <p className="font-display text-lg font-normal text-gray-900 truncate">
              {tituloData}
            </p>
          </div>

          <button
            type="button"
            onClick={() => shiftDay(1)}
            aria-label="Próximo dia"
            className="w-10 h-10 flex items-center justify-center rounded-xl ring-1 ring-inset ring-gray-200
              bg-white hover:bg-gray-50 active:scale-95 transition shrink-0"
          >
            <i className="ti ti-chevron-right text-lg text-gray-700" aria-hidden="true" />
          </button>
        </div>

        {/* Atalhos fáceis: Ontem, Hoje, Amanhã, Escolher data */}
        <div className="grid grid-cols-4 gap-1.5">
          {[
            { label: 'Ontem', iso: ontemIso },
            { label: 'Hoje', iso: hojeIso },
            { label: 'Amanhã', iso: amanhaIso },
          ].map(item => {
            const ativo = isoDate === item.iso
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => jumpToISO(item.iso)}
                className={`py-2 rounded-xl text-xs font-semibold transition-all active:scale-95
                  ${ativo
                    ? 'bg-brand-500 text-white shadow-sm'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200/70'
                  }`}
              >
                {item.label}
              </button>
            )
          })}

          <label
            className="relative py-2 rounded-xl text-xs font-semibold bg-gray-100 text-gray-700
              hover:bg-gray-200/70 transition-all flex items-center justify-center gap-1 cursor-pointer"
          >
            <i className="ti ti-calendar text-sm text-brand-600" aria-hidden="true" />
            <span>Outro dia</span>
            <input
              type="date"
              value={isoDate}
              onChange={e => e.target.value && jumpToISO(e.target.value)}
              aria-label="Escolher outra data"
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
            />
          </label>
        </div>
      </div>

      <ErrorBox onRetry={onRefresh}>{errorDia}</ErrorBox>

      {/* ── Grande Cartão de Ganhos do Dia ── */}
      {loadingDia ? (
        <Skeleton className="h-44 rounded-3xl" />
      ) : (
        <div className="bg-gradient-to-br from-brand-600 to-brand-800 text-white rounded-3xl p-6 shadow-float">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-brand-100 text-sm font-medium">{rotuloGanho}</p>
              <p className="font-sans text-4xl sm:text-[2.75rem] leading-none font-semibold tracking-tight tabular-nums mt-2">
                {formatBRL(totalExibido)}
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
              <i className="ti ti-cash text-2xl text-white" aria-hidden="true" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mt-4 text-sm text-brand-100">
            <span className="inline-flex items-center gap-1.5 font-medium text-white">
              <i className="ti ti-users text-base text-brand-200" aria-hidden="true" />
              {agendamentosFiltrados.length}{' '}
              {agendamentosFiltrados.length === 1 ? 'cliente marcada' : 'clientes marcadas'}
            </span>
            {filtroProf === 'todas' && resumoSalao.totalServicos > 0 && (
              <span>· {resumoSalao.totalServicos} serviços no total</span>
            )}
            {canceladosDia > 0 && filtroProf === 'todas' && (
              <span>· {canceladosDia} {canceladosDia === 1 ? 'desmarcado' : 'desmarcados'}</span>
            )}
          </div>

          {/* Se hoje e salão todo: mostra quanto já foi atendido e quanto falta entrar */}
          {isToday && filtroProf === 'todas' && agendamentosDia.length > 0 && (
            <div className="grid grid-cols-2 gap-2.5 mt-5 pt-4 border-t border-white/15">
              <div className="bg-white/10 rounded-2xl px-3.5 py-2.5">
                <p className="text-xs text-brand-100">Já atendido hoje</p>
                <p className="font-semibold text-base tabular-nums mt-0.5">
                  {formatBRL(resumoSalao.jaEntrou)}
                </p>
              </div>
              <div className="bg-white/10 rounded-2xl px-3.5 py-2.5">
                <p className="text-xs text-brand-100">Ainda vai entrar hoje</p>
                <p className="font-semibold text-base tabular-nums mt-0.5">
                  {formatBRL(resumoSalao.faltaEntrar)}
                </p>
              </div>
            </div>
          )}

          {/* Se filtrou 1 profissional, continua mostrando o total geral do salão embaixo */}
          {funcionariaSelecionada && (
            <div className="mt-4 pt-3.5 border-t border-white/15 flex items-center justify-between text-xs text-brand-100">
              <span>Total do salão inteiro neste dia ({agendamentosDia.length} clientes):</span>
              <strong className="text-white font-semibold tabular-nums text-sm">
                {formatBRL(resumoSalao.total)}
              </strong>
            </div>
          )}
        </div>
      )}

      {/* ── Quanto cada profissional faz no dia (também serve como filtro!) ── */}
      <div>
        <div className="flex items-baseline justify-between mb-2.5 px-1">
          <h2 className="text-sm font-semibold text-gray-800">
            Divisão por profissional no dia
          </h2>
          <span className="text-xs text-gray-500">Toque para filtrar</span>
        </div>

        {loadingFuncionarias ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-32 rounded-2xl shrink-0" />)}
          </div>
        ) : (
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
            <button
              type="button"
              onClick={() => setFiltroProf('todas')}
              aria-pressed={filtroProf === 'todas'}
              className={`px-4 py-2.5 rounded-2xl text-left shrink-0 transition-all active:scale-95
                ${filtroProf === 'todas'
                  ? 'bg-gray-900 text-white shadow-soft'
                  : 'bg-white text-gray-700 ring-1 ring-inset ring-gray-200 hover:ring-gray-300'
                }`}
            >
              <p className="text-xs font-medium opacity-80">Salão todo</p>
              <p className="text-sm font-bold tabular-nums mt-0.5">
                {formatBRL(resumoSalao.total)}
              </p>
              <p className="text-[11px] opacity-75 tabular-nums">
                {agendamentosDia.length} {agendamentosDia.length === 1 ? 'cliente' : 'clientes'}
              </p>
            </button>

            {funcionarias.map(f => {
              const cor = COR_MAP[f.cor] ?? COR_MAP.teal
              const info = resumoSalao.porFunc[f.id] ?? { qtd: 0, total: 0 }
              const active = filtroProf === f.id
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFiltroProf(f.id)}
                  aria-pressed={active}
                  className={`px-4 py-2.5 rounded-2xl text-left shrink-0 transition-all active:scale-95
                    ${active
                      ? 'bg-gray-900 text-white shadow-soft'
                      : 'bg-white text-gray-700 ring-1 ring-inset ring-gray-200 hover:ring-gray-300'
                    }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${active ? 'bg-brand-300' : cor.dot}`}
                      aria-hidden="true"
                    />
                    <p className="text-xs font-semibold">{f.nome.split(' ')[0]}</p>
                  </div>
                  <p className="text-sm font-bold tabular-nums mt-0.5">
                    {formatBRL(info.total)}
                  </p>
                  <p className="text-[11px] opacity-75 tabular-nums">
                    {info.qtd} {info.qtd === 1 ? 'cliente' : 'clientes'}
                  </p>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* ── Destaque: Próxima cliente ── */}
      {!loadingDia && proximoAg && (
        <div className="bg-white rounded-2xl ring-1 ring-brand-200 p-4 shadow-soft flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center shrink-0">
              <i className="ti ti-clock text-xl" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-brand-700">
                {isToday ? 'Próxima cliente a ser atendida' : 'Primeira cliente do dia'}
              </p>
              <p className="text-sm font-bold text-gray-900 truncate">
                {proximoAg.cliente_nome} · {proximoAg.hora?.slice(0, 5)}
              </p>
              <p className="text-xs text-gray-500 truncate">
                {getServicosDoAgendamento(proximoAg).map(s => s.nome).join(' + ')}
                {proximoAg.funcionarias?.nome ? ` (${proximoAg.funcionarias.nome.split(' ')[0]})` : ''}
              </p>
            </div>
          </div>

          <a
            href={buildWhatsAppUrl(proximoAg.cliente_phone)}
            target="_blank"
            rel="noreferrer"
            aria-label={`Chamar ${proximoAg.cliente_nome} no WhatsApp`}
            className="w-10 h-10 rounded-xl bg-brand-500 hover:bg-brand-600 text-white
              flex items-center justify-center shrink-0 shadow-sm active:scale-95 transition"
          >
            <i className="ti ti-brand-whatsapp text-lg" aria-hidden="true" />
          </a>
        </div>
      )}

      {/* ── Lista de Clientes ou Grade de Horários ── */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-3 px-1">
          <h2 className="text-sm font-semibold text-gray-800">
            {funcionariaSelecionada
              ? `Agenda de ${funcionariaSelecionada.nome}`
              : 'Todas as clientes marcadas no dia'}
          </h2>

          {funcionariaSelecionada && (
            <div className="flex bg-gray-100 p-0.5 rounded-xl text-xs font-medium">
              <button
                type="button"
                onClick={() => setModoVisual('lista')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  modoVisual === 'lista' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
                }`}
              >
                Resumo
              </button>
              <button
                type="button"
                onClick={() => setModoVisual('horarios')}
                className={`px-2.5 py-1 rounded-lg transition ${
                  modoVisual === 'horarios' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500'
                }`}
              >
                Horários livres
              </button>
            </div>
          )}
        </div>

        {loadingDia ? (
          <SkeletonList count={4} className="flex flex-col gap-2.5" itemClassName="h-20 rounded-2xl" />
        ) : funcionariaSelecionada && modoVisual === 'horarios' ? (
          <div className="bg-white rounded-2xl ring-1 ring-gray-900/5 p-4 shadow-soft">
            <GradeHorariosProfissional
              agendamentos={agendamentosFiltrados}
              onSelect={setSelectedAg}
            />
          </div>
        ) : (
          <ListaClientesDia
            agendamentos={agendamentosFiltrados}
            isToday={isToday}
            mostrarProfissional={!funcionariaSelecionada}
            onSelect={setSelectedAg}
          />
        )}
      </div>

      <AgendamentoDetalheModal
        ag={selectedAg}
        senha={senha}
        onClose={() => setSelectedAg(null)}
        onCanceled={onRefresh}
      />
    </div>
  )
}
