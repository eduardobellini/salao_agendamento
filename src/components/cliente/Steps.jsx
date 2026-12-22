import { useEffect, useRef, useState } from 'react'
import { useServicos, useFuncionarias, useHorariosOcupados } from '../../hooks/useAgendamento'
import { HOURS, DAYS, MONTHS, COR_MAP } from '../../lib/constants'
import {
  BtnPrimary,
  SectionLabel,
  EditBanner,
  ErrorBox,
  Skeleton,
} from '../shared/UI'

// ─── Utilitários ────────────────────────────────────────────────────────────

function toLocalISODate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function getMonthCalendar(year, month) {
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstDow = new Date(year, month, 1).getDay() // 0 = Dom
  const cells = []
  for (let i = 0; i < firstDow; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(year, month, d))
  return cells
}

function isSlotPast(iso, hora) {
  const [Y, M, D] = iso.split('-').map(Number)
  const [h, m] = hora.split(':').map(Number)
  return new Date(Y, M - 1, D, h, m) <= new Date()
}

function formatPrice(val) {
  return `R$ ${Number(val).toFixed(2).replace('.', ',')}`
}

// Barra de ações comum a todas as etapas. Fica presa acima da navegação, para o
// botão (e o total) estarem sempre à vista, sem precisar rolar até o fim.
function StepActions({ onNext, onBack, disabled, editMode, children }) {
  return (
    <div
      className="sticky z-10 bottom-[calc(60px+env(safe-area-inset-bottom))] sm:bottom-0 -mx-5 sm:-mx-8
        px-5 sm:px-8 py-3 bg-white border-t border-gray-200 rounded-b-3xl flex items-center gap-3"
    >
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          aria-label={editMode ? 'Cancelar edição' : 'Voltar'}
          className="w-12 h-12 shrink-0 rounded-2xl ring-1 ring-inset ring-gray-200 text-gray-600
            hover:bg-gray-100 hover:text-gray-900 active:scale-95 transition flex items-center justify-center"
        >
          <i className="ti ti-arrow-left text-lg" aria-hidden="true" />
        </button>
      )}
      {children}
      <BtnPrimary onClick={onNext} disabled={disabled} className="flex-1 min-h-[48px] !px-4">
        {editMode ? 'Salvar alteração' : 'Continuar'}
        {!editMode && <i className="ti ti-arrow-right text-sm max-[359px]:hidden" aria-hidden="true" />}
      </BtnPrimary>
    </div>
  )
}

// Linha de escolha (serviço ou profissional): ocupa a largura toda da folha
function LinhaOpcao({ sel, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={sel}
      className={`w-full flex items-center gap-3.5 px-5 sm:px-8 py-3 min-h-[64px] text-left
        transition-colors duration-150 focus-visible:-outline-offset-4
        ${sel ? 'bg-brand-50' : 'hover:bg-gray-50 active:bg-gray-100'}`}
    >
      {children}
    </button>
  )
}

const LISTA = '-mx-5 sm:-mx-8 divide-y divide-gray-100'

function ListaCarregando({ linhas, rotulo }) {
  return (
    <div role="status" aria-label={rotulo} className={LISTA}>
      {Array.from({ length: linhas }, (_, i) => (
        <div key={i} className="flex items-center gap-3.5 px-5 sm:px-8 h-16">
          <Skeleton className="w-10 h-10 shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  )
}

// ─── Step 1: Serviço ────────────────────────────────────────────────────────

export function StepServico({ selected, onToggle, onNext, editMode, onCancelEdit }) {
  const { servicos, loading, error } = useServicos()

  const selecionados = selected ?? []
  const isSel = id => selecionados.some(s => s.id === id)
  const total = selecionados.reduce((acc, s) => acc + Number(s.preco), 0)
  const duracaoTotal = selecionados.reduce((acc, s) => acc + (s.duracao_min ?? 0), 0)

  return (
    <div>
      {editMode && <EditBanner onCancel={onCancelEdit} />}


      <ErrorBox className="mb-4" onRetry={() => window.location.reload()}>
        {error && 'Não foi possível carregar os serviços.'}
      </ErrorBox>

      {loading ? (
        <ListaCarregando linhas={8} rotulo="Carregando os serviços" />
      ) : (
        <div className={LISTA}>
          {servicos.map(s => {
            const sel = isSel(s.id)
            return (
              <LinhaOpcao key={s.id} sel={sel} onClick={() => onToggle(s)}>
                <span
                  className={`w-10 h-10 rounded-xl flex max-[359px]:hidden items-center justify-center text-xl shrink-0
                    transition-colors duration-150 ${sel ? 'bg-brand-500 text-white' : 'bg-gray-100 text-brand-600'}`}
                >
                  <i className={`ti ti-${s.icone}`} aria-hidden="true" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-gray-900 leading-tight">{s.nome}</span>
                  <span className="block text-sm text-gray-500 mt-0.5 tabular-nums">{s.duracao_min} min</span>
                </span>
                <span className="text-[15px] text-gray-900 whitespace-nowrap shrink-0 tabular-nums">
                  {formatPrice(s.preco)}
                </span>
                <span
                  aria-hidden="true"
                  className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors duration-150
                    ${sel ? 'bg-brand-500 text-white' : 'ring-1 ring-inset ring-gray-300 bg-white'}`}
                >
                  {sel && <i className="ti ti-check text-sm" />}
                </span>
              </LinhaOpcao>
            )
          })}
        </div>
      )}

      <StepActions onNext={onNext} disabled={selecionados.length === 0} editMode={editMode}>
        {selecionados.length > 0 && (
          <div aria-live="polite" className="shrink-0 tabular-nums leading-tight pr-1">
            <p className="text-lg font-semibold text-gray-900">{formatPrice(total)}</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {selecionados.length} {selecionados.length === 1 ? 'serviço' : 'serviços'} · {duracaoTotal} min
            </p>
          </div>
        )}
      </StepActions>
    </div>
  )
}

// ─── Step 2: Profissional ───────────────────────────────────────────────────

export function StepFuncionaria({
  selected,
  onSelect,
  onNext,
  onBack,
  editMode,
  onCancelEdit,
}) {
  const { funcionarias, loading, error } = useFuncionarias()

  return (
    <div>
      {editMode && <EditBanner onCancel={onCancelEdit} />}


      <ErrorBox className="mb-4" onRetry={() => window.location.reload()}>
        {error && 'Não foi possível carregar as profissionais.'}
      </ErrorBox>

      {loading ? (
        <ListaCarregando linhas={4} rotulo="Carregando as profissionais" />
      ) : (
        <div className={LISTA}>
          {funcionarias.map(f => {
            const cor = COR_MAP[f.cor] ?? COR_MAP.teal
            const sel = selected?.id === f.id
            return (
              <LinhaOpcao key={f.id} sel={sel} onClick={() => onSelect(f)}>
                <span
                  className={`w-14 h-14 my-1 rounded-2xl flex items-center justify-center shrink-0
                    font-display text-xl transition-colors duration-150
                    ${sel ? 'bg-brand-500 text-white' : `${cor.bg} ${cor.text}`}`}
                  aria-hidden="true"
                >
                  {f.initials}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-semibold text-gray-900 leading-tight">{f.nome}</span>
                  <span className="block text-sm text-gray-500 mt-0.5">{f.especialidade}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors duration-150
                    ${sel ? 'bg-brand-500 text-white' : 'ring-1 ring-inset ring-gray-300 bg-white'}`}
                >
                  {sel && <i className="ti ti-check text-sm" />}
                </span>
              </LinhaOpcao>
            )
          })}
        </div>
      )}

      <StepActions onNext={onNext} onBack={onBack} disabled={!selected} editMode={editMode} />
    </div>
  )
}

// ─── Step 3: Data e Horário ─────────────────────────────────────────────────

const PERIODOS = [
  { nome: 'Manhã', horas: HOURS.filter(h => h < '12:00') },
  { nome: 'Tarde', horas: HOURS.filter(h => h >= '12:00') },
].filter(p => p.horas.length > 0)

function Periodo({ nome, children }) {
  return (
    <div>
      <h3 className="text-sm text-gray-500 mb-1.5">{nome}</h3>
      <div className="grid grid-cols-4 gap-2">{children}</div>
    </div>
  )
}

export function StepDataHora({
  funcionariaId,
  duracaoMin,
  reloadToken,
  selectedData,
  selectedHora,
  onSelectData,
  onSelectHora,
  onNext,
  onBack,
  editMode,
  onCancelEdit,
}) {
  const hoje = new Date()
  hoje.setHours(0, 0, 0, 0)
  const hojeIso = toLocalISODate(hoje)

  const [calYear, setCalYear] = useState(hoje.getFullYear())
  const [calMonth, setCalMonth] = useState(hoje.getMonth())

  // A duração total entra na consulta: um atendimento de 2h só cabe onde
  // houver 2 horas livres seguidas.
  const { ocupados, loading: loadingSlots, error: errSlots, refetch } =
    useHorariosOcupados(funcionariaId, selectedData, duracaoMin, reloadToken)
  const cells = getMonthCalendar(calYear, calMonth)
  const isCurrentMonth = calYear === hoje.getFullYear() && calMonth === hoje.getMonth()

  const slots = selectedData
    ? HOURS.map(h => ({ h, disabled: ocupados.includes(h) || isSlotPast(selectedData, h) }))
    : []
  const semHorarios = !loadingSlots && !errSlots && slots.length > 0 && slots.every(s => s.disabled)

  function prevMonth() {
    if (calMonth === 0) { setCalMonth(11); setCalYear(y => y - 1) }
    else setCalMonth(m => m - 1)
  }
  function nextMonth() {
    if (calMonth === 11) { setCalMonth(0); setCalYear(y => y + 1) }
    else setCalMonth(m => m + 1)
  }

  // Ao tocar em um dia, traz os horários para a tela: em celulares pequenos eles
  // ficavam escondidos abaixo do calendário.
  const horariosRef = useRef(null)
  const tocouNoDia = useRef(false)
  useEffect(() => {
    if (!tocouNoDia.current) return
    tocouNoDia.current = false
    const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    horariosRef.current?.scrollIntoView({ block: 'nearest', behavior: calmo ? 'auto' : 'smooth' })
  }, [selectedData])

  function handleSelectData(iso) {
    tocouNoDia.current = true
    onSelectData(iso)
    onSelectHora(null)
  }

  return (
    <div>
      {editMode && <EditBanner onCancel={onCancelEdit} />}


      {/* Navegação de mês */}
      <div className="flex items-center justify-between pt-3 mb-2">
        <h2 className="font-display text-xl font-normal tracking-tight text-gray-900" aria-live="polite">
          {MONTHS[calMonth]} <span className="text-gray-400 tabular-nums">{calYear}</span>
        </h2>
        <div className="flex gap-1">
          <button
            onClick={prevMonth}
            disabled={isCurrentMonth}
            aria-label="Mês anterior"
            className="w-9 h-9 rounded-xl flex items-center justify-center active:scale-95
              hover:bg-gray-100 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent transition"
          >
            <i className="ti ti-chevron-left text-lg text-gray-600" />
          </button>
          <button
            onClick={nextMonth}
            aria-label="Próximo mês"
            className="w-9 h-9 rounded-xl flex items-center justify-center active:scale-95 hover:bg-gray-100 transition"
          >
            <i className="ti ti-chevron-right text-lg text-gray-600" />
          </button>
        </div>
      </div>

      {/* Cabeçalho dias da semana */}
      <div className="grid grid-cols-7 gap-1 mb-1" aria-hidden="true">
        {DAYS.map(d => (
          <div key={d} className="text-center text-xs text-gray-500 py-1">
            {d}
          </div>
        ))}
      </div>

      {/* Grade de dias */}
      <div className="grid grid-cols-7 gap-1 mb-6">
        {cells.map((d, i) => {
          if (!d) return <div key={`e-${i}`} />
          const disabled = d.getDay() === 0 || d < hoje
          const iso = toLocalISODate(d)
          const sel = selectedData === iso
          const isHoje = iso === hojeIso
          return (
            <button
              key={iso}
              disabled={disabled}
              onClick={() => handleSelectData(iso)}
              aria-pressed={sel}
              aria-label={`${DAYS[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`}
              className={`relative min-h-[44px] rounded-xl transition duration-150 text-[15px]
                tabular-nums active:scale-95
                ${disabled
                  ? 'text-gray-300 cursor-not-allowed'
                  : sel
                  ? 'bg-brand-500 text-white font-semibold'
                  : 'bg-brand-50 text-gray-900 font-semibold hover:bg-brand-200'
                }`}
            >
              {d.getDate()}
              {isHoje && (
                <span
                  aria-hidden="true"
                  className={`absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full
                    ${sel ? 'bg-white' : 'bg-brand-500'}`}
                />
              )}
            </button>
          )
        })}
      </div>

      {selectedData ? (
        <div ref={horariosRef} className="mb-6 scroll-mt-20 scroll-mb-40">
          <SectionLabel>Horários livres</SectionLabel>
          {duracaoMin > 60 && (
            <p className="text-sm text-gray-500 -mt-1.5 mb-4">
              Seu atendimento leva cerca de {Math.floor(duracaoMin / 60)}h
              {duracaoMin % 60 ? `${duracaoMin % 60}` : ''}, então só mostramos
              horários com tempo livre suficiente.
            </p>
          )}
          <ErrorBox className="mb-4" onRetry={refetch}>{errSlots}</ErrorBox>
          {errSlots ? null : loadingSlots ? (
            // Mesmo tamanho da grade real, para nada pular quando os horários chegam
            <div role="status" aria-label="Buscando horários livres" className="space-y-4">
              {PERIODOS.map(p => (
                <Periodo key={p.nome} nome={p.nome}>
                  {p.horas.map(h => <Skeleton key={h} className="h-12 !rounded-xl" />)}
                </Periodo>
              ))}
            </div>
          ) : semHorarios ? (
            <div className="bg-gray-100 rounded-xl px-4 py-5 text-center">
              <p className="text-sm font-medium text-gray-800">Nenhum horário livre neste dia</p>
              <p className="text-sm text-gray-500 mt-0.5">Tente outro dia ou outra profissional.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {PERIODOS.map(p => (
                <Periodo key={p.nome} nome={p.nome}>
                  {slots.filter(x => p.horas.includes(x.h)).map(({ h, disabled }) => {
                    const sel = selectedHora === h
                    return (
                      <button
                        key={h}
                        type="button"
                        disabled={disabled}
                        onClick={() => onSelectHora(h)}
                        aria-pressed={sel}
                        className={`min-h-[48px] rounded-xl text-[15px] transition duration-150
                          tabular-nums active:scale-95
                          ${disabled
                            ? 'text-gray-300 line-through cursor-not-allowed'
                            : sel
                            ? 'bg-brand-500 text-white font-semibold'
                            : 'bg-brand-50 text-gray-900 font-semibold hover:bg-brand-200'
                          }`}
                      >
                        {h}
                      </button>
                    )
                  })}
                </Periodo>
              ))}
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-gray-500 mb-6 flex items-center gap-2">
          <i className="ti ti-hand-finger text-base text-gray-400" aria-hidden="true" />
          Toque em um dia para ver os horários.
        </p>
      )}

      <StepActions
        onNext={onNext}
        onBack={onBack}
        disabled={!selectedData || !selectedHora}
        editMode={editMode}
      />
    </div>
  )
}

// ─── Step 4: Dados pessoais ─────────────────────────────────────────────────

function formatPhone(raw) {
  const digits = raw.replace(/\D/g, '').slice(0, 11)
  if (digits.length <= 2) return digits
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`
  if (digits.length <= 10)
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
}

const inputBase = `w-full rounded-xl py-3 text-gray-900 bg-white ring-1 ring-inset
  placeholder:text-gray-400 focus:outline-none focus:ring-2 transition`

function inputState(invalid) {
  return invalid
    ? 'ring-red-300 focus:ring-red-400'
    : 'ring-gray-200 hover:ring-gray-300 focus:ring-brand-500'
}

export function StepDados({
  nome,
  setNome,
  phone,
  setPhone,
  onNext,
  onBack,
  editMode,
  onCancelEdit,
}) {
  const [touched, setTouched] = useState({ nome: false, phone: false })

  const nomeOk = nome.trim().length > 2
  const phoneOk = phone.replace(/\D/g, '').length >= 10
  const valid = nomeOk && phoneOk

  const nomeErr = touched.nome && !nomeOk
  const phoneErr = touched.phone && !phoneOk

  return (
    <div>
      {editMode && <EditBanner onCancel={onCancelEdit} />}


      <div className="flex flex-col gap-5 pt-3 pb-7">
        <div>
          <label htmlFor="cliente-nome" className="text-sm font-medium text-gray-700 block mb-1.5">
            Nome completo
          </label>
          <input
            id="cliente-nome"
            type="text"
            value={nome}
            onChange={e => setNome(e.target.value)}
            onBlur={() => setTouched(t => ({ ...t, nome: true }))}
            placeholder="Ana Beatriz Lopes"
            autoComplete="name"
            aria-invalid={nomeErr || undefined}
            aria-describedby={nomeErr ? 'cliente-nome-erro' : undefined}
            className={`${inputBase} px-4 ${inputState(nomeErr)}`}
          />
          {nomeErr && (
            <p id="cliente-nome-erro" className="text-sm text-red-600 mt-1.5">
              Digite seu nome com pelo menos 3 letras.
            </p>
          )}
        </div>

        <div>
          <label htmlFor="cliente-phone" className="text-sm font-medium text-gray-700 block mb-1.5">
            WhatsApp
          </label>
          <div className="relative">
            <i
              className="ti ti-brand-whatsapp absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
              aria-hidden="true"
            />
            <input
              id="cliente-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={e => setPhone(formatPhone(e.target.value))}
              onBlur={() => setTouched(t => ({ ...t, phone: true }))}
              placeholder="(21) 98436-1207"
              autoComplete="tel"
              aria-invalid={phoneErr || undefined}
              aria-describedby={phoneErr ? 'cliente-phone-erro' : undefined}
              className={`${inputBase} pl-10 pr-4 tabular-nums ${inputState(phoneErr)}`}
            />
          </div>
          {phoneErr && (
            <p id="cliente-phone-erro" className="text-sm text-red-600 mt-1.5">
              Informe o número com DDD, por exemplo (21) 98436-1207.
            </p>
          )}
        </div>
      </div>

      <StepActions onNext={onNext} onBack={onBack} disabled={!valid} editMode={editMode} />
    </div>
  )
}
