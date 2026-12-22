import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { StepServico, StepFuncionaria, StepDataHora, StepDados } from '../components/cliente/Steps'
import { Resumo } from '../components/cliente/Resumo'
import { StepIndicator, BtnPrimary, Folha, Topo } from '../components/shared/UI'
import { adiantarFuncionarias, criarAgendamento, somaDuracao } from '../hooks/useAgendamento'
import { DAYS, MONTHS } from '../lib/constants'

const TOTAL = 5
const TITULOS = [
  ['Quais serviços?', 'Escolha um ou mais. Você pode combinar, por exemplo, corte e escova.'],
  ['Com quem?', 'Escolha a profissional que vai te atender.'],
  ['Quando fica bom?', 'Escolha o dia e depois um horário livre.'],
  ['Quase lá', 'Usamos seu WhatsApp só para falar sobre este horário.'],
  ['Confira sua reserva', 'Toque em “Alterar” para ajustar qualquer item.'],
]
const STEP_LABELS = ['Serviços', 'Profissional', 'Data e horário', 'Seus dados', 'Confirmação']

function formatDateBR(iso) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, m - 1, d)
  return `${DAYS[date.getDay()]}, ${d} de ${MONTHS[m - 1]}`
}

export default function AgendamentoPage({ active = true }) {
  const [step, setStep] = useState(1)
  const [editingStep, setEditingStep] = useState(null)

  // Recarrega a disponibilidade sempre que esta tela volta a ficar ativa
  const [availToken, setAvailToken] = useState(0)
  useEffect(() => {
    if (active) setAvailToken(t => t + 1)
  }, [active])

  useEffect(adiantarFuncionarias, [])

  const [servicos, setServicos] = useState([])
  const [funcionaria, setFuncionaria] = useState(null)
  const [data, setData] = useState(null)
  const [hora, setHora] = useState(null)
  const [nome, setNome] = useState('')
  const [phone, setPhone] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [success, setSuccess] = useState(false)

  // Cada etapa começa do topo (antes o título ficava escondido sob o cabeçalho).
  // Antes da pintura, para não aparecer na posição antiga e depois pular.
  const primeiraVez = useRef(true)
  useLayoutEffect(() => {
    if (primeiraVez.current) { primeiraVez.current = false; return }
    window.scrollTo(0, 0)
  }, [step, success])

  const isEditing = editingStep !== null
  const duracaoTotal = somaDuracao(servicos)

  // ── Navegação de edição ──────────────────────────────────────────────────

  function goToEdit(targetStep) {
    setEditingStep(targetStep)
    setStep(targetStep)
    setError(null)
  }

  function cancelEdit() {
    setEditingStep(null)
    setStep(5)
  }

  function saveAndReturn() {
    setEditingStep(null)
    setStep(5)
  }

  // ── Seleções ─────────────────────────────────────────────────────────────

  function toggleServico(s) {
    const novo = servicos.some(x => x.id === s.id)
      ? servicos.filter(x => x.id !== s.id)
      : [...servicos, s]
    setServicos(novo)
    // Mudar os serviços muda a duração — o horário escolhido pode não caber mais.
    if (somaDuracao(novo) !== duracaoTotal) setHora(null)
  }

  function handleSelectFuncionaria(f) {
    // ao trocar de profissional, limpa data e horário (slots diferentes)
    if (f.id !== funcionaria?.id) {
      setData(null)
      setHora(null)
    }
    setFuncionaria(f)
  }

  // ── Handlers de avanço ───────────────────────────────────────────────────

  // Se a edição invalidou o horário (troca de profissional ou de duração),
  // força reescolher antes de voltar ao resumo.
  function next1() {
    if (isEditing && (!data || !hora)) { setEditingStep(3); setStep(3) }
    else if (isEditing) saveAndReturn()
    else setStep(2)
  }
  function next2() {
    if (isEditing && (!data || !hora)) { setEditingStep(3); setStep(3) }
    else if (isEditing) saveAndReturn()
    else setStep(3)
  }
  function next3() { isEditing ? saveAndReturn() : setStep(4) }
  function next4() { isEditing ? saveAndReturn() : setStep(5) }

  // ── Confirmação final ────────────────────────────────────────────────────

  async function handleConfirm() {
    // Proteção: garante que tudo está preenchido antes de enviar
    if (servicos.length === 0) { setError('Selecione ao menos um serviço.'); setStep(1); return }
    if (!funcionaria)          { setError('Escolha uma profissional.');      setStep(2); return }
    if (!data || !hora)        { setError('Escolha a data e o horário.');    setStep(3); return }

    setLoading(true)
    setError(null)
    try {
      await criarAgendamento({
        funcionariaId: funcionaria.id,
        servicos,
        clienteNome: nome,
        clientePhone: phone,
        data,
        hora,
      })
      setSuccess(true)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  function reset() {
    setStep(1)
    setEditingStep(null)
    setServicos([])
    setFuncionaria(null)
    setData(null)
    setHora(null)
    setNome('')
    setPhone('')
    setError(null)
    setSuccess(false)
  }

  // ── Tela de sucesso ──────────────────────────────────────────────────────

  if (success) {
    return (
      <div role="status">
        <Topo title="Horário reservado" subtitle="Te esperamos no salão.">
          <span className="animate-pop w-14 h-14 mb-5 rounded-full bg-petal-300 text-brand-900 flex items-center justify-center">
            <i className="ti ti-check text-3xl" aria-hidden="true" />
          </span>
        </Topo>
        <div className="max-w-lg mx-auto px-3 sm:px-0 -mt-10 pb-8">
          <Folha className="animate-surgir pt-6 pb-6">
            <p className="font-display text-2xl leading-tight text-gray-900 tabular-nums">{formatDateBR(data)}</p>
            <p className="font-display text-2xl leading-tight text-brand-500 tabular-nums mt-0.5">às {hora}</p>
            <p className="text-gray-600 mt-4 pt-4 border-t border-gray-200 mb-7">
              {servicos.map(s => s.nome).join(', ')} com{' '}
              <span className="font-semibold text-gray-900">{funcionaria?.nome}</span>
            </p>
            <BtnPrimary onClick={reset}>Fazer outro agendamento</BtnPrimary>
            <p className="text-sm text-gray-500 mt-4 text-center">
              Para ver ou cancelar, use a aba “Meus horários”.
            </p>
          </Folha>
        </div>
      </div>
    )
  }

  // ── Fluxo principal ──────────────────────────────────────────────────────

  return (
    <div>
      <Topo title={TITULOS[step - 1][0]} subtitle={TITULOS[step - 1][1]} chave={step}>
        <StepIndicator current={step} total={TOTAL} labels={STEP_LABELS} />
      </Topo>

      <div className="max-w-lg mx-auto px-3 sm:px-0 -mt-10 pb-8">
        <Folha className="pt-2">
          {/* Só animação de entrada: esperar a saída deixava o cartão em branco */}
          <div key={step} className="animate-etapa">
            {step === 1 && (
              <StepServico
                selected={servicos}
                onToggle={toggleServico}
                onNext={next1}
                editMode={isEditing}
                onCancelEdit={cancelEdit}
              />
            )}

            {step === 2 && (
              <StepFuncionaria
                selected={funcionaria}
                onSelect={handleSelectFuncionaria}
                onNext={next2}
                onBack={isEditing ? cancelEdit : () => setStep(1)}
                editMode={isEditing}
                onCancelEdit={cancelEdit}
              />
            )}

            {step === 3 && (
              <StepDataHora
                funcionariaId={funcionaria?.id}
                duracaoMin={duracaoTotal}
                reloadToken={availToken}
                selectedData={data}
                selectedHora={hora}
                onSelectData={setData}
                onSelectHora={setHora}
                onNext={next3}
                onBack={isEditing ? cancelEdit : () => setStep(2)}
                editMode={isEditing}
                onCancelEdit={cancelEdit}
              />
            )}

            {step === 4 && (
              <StepDados
                nome={nome}
                setNome={setNome}
                phone={phone}
                setPhone={setPhone}
                onNext={next4}
                onBack={isEditing ? cancelEdit : () => setStep(3)}
                editMode={isEditing}
                onCancelEdit={cancelEdit}
              />
            )}

            {step === 5 && (
              <Resumo
                servicos={servicos}
                funcionaria={funcionaria}
                data={data}
                hora={hora}
                nome={nome}
                phone={phone}
                onConfirm={handleConfirm}
                onEdit={goToEdit}
                loading={loading}
                error={error}
              />
            )}
          </div>
        </Folha>
      </div>
    </div>
  )
}
