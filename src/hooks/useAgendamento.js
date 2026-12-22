import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { garantirIcones } from '../lib/icones'

function toLocalISODate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function soDigitos(v) {
  return (v ?? '').replace(/\D/g, '')
}

// Extrai a lista de serviços de um agendamento, lidando com o novo formato
// (tabela de junção) e com registros antigos de serviço único.
export function getServicosDoAgendamento(ag) {
  const lista = (ag?.agendamento_servicos ?? [])
    .map(j => j.servicos)
    .filter(Boolean)
  if (lista.length) return lista
  return ag?.servicos ? [ag.servicos] : []
}

export function somaDuracao(servicos) {
  return (servicos ?? []).reduce((acc, s) => acc + (s.duracao_min ?? 0), 0)
}

export function somaPreco(servicos) {
  return (servicos ?? []).reduce((acc, s) => acc + Number(s.preco ?? 0), 0)
}

export function getValorDoAgendamento(ag) {
  if (ag?.valor_total != null) return Number(ag.valor_total)
  return somaPreco(getServicosDoAgendamento(ag))
}

// Catálogo (serviços e profissionais): muda raramente, então fica guardado na
// memória da página. Trocar de etapa não busca de novo nem mostra "carregando".
const VALIDADE_CATALOGO = 5 * 60 * 1000

function criarCatalogo(buscar) {
  let dados = null
  let buscadoEm = 0
  let emAndamento = null

  function carregar() {
    if (dados && Date.now() - buscadoEm < VALIDADE_CATALOGO) return Promise.resolve(dados)
    // Quem chegar durante a busca aproveita o mesmo pedido
    emAndamento ??= (async () => {
      try {
        const { data, error } = await buscar()
        if (error) throw error
        dados = data ?? []
        buscadoEm = Date.now()
        return dados
      } finally {
        emAndamento = null
      }
    })()
    return emAndamento
  }

  return { carregar, atual: () => dados }
}

const catalogoServicos = criarCatalogo(async () => {
  const res = await supabase.from('servicos').select('*').eq('ativo', true).order('nome')
  garantirIcones((res.data ?? []).map(s => s.icone))
  return res
})

const catalogoFuncionarias = criarCatalogo(() =>
  supabase.from('funcionarias').select('*').eq('ativa', true).order('nome'),
)

const VAZIO = []

function useCatalogo(catalogo) {
  const [dados, setDados] = useState(catalogo.atual)
  const [error, setError] = useState(null)

  useEffect(() => {
    let cancelled = false
    catalogo.carregar().then(
      lista => { if (!cancelled) setDados(lista) },
      // Se já há uma lista na tela, uma falha ao atualizar não atrapalha
      err => { if (!cancelled && !catalogo.atual()) setError(err.message) },
    )
    return () => { cancelled = true }
  }, [catalogo])

  return { dados: dados ?? VAZIO, loading: !dados && !error, error }
}

/** Busca as profissionais com antecedência, enquanto a cliente escolhe os serviços. */
export function adiantarFuncionarias() {
  catalogoFuncionarias.carregar().catch(() => {}) // se falhar, a etapa 2 tenta de novo
}

export function useServicos() {
  const { dados, loading, error } = useCatalogo(catalogoServicos)
  return { servicos: dados, loading, error }
}

export function useFuncionarias() {
  const { dados, loading, error } = useCatalogo(catalogoFuncionarias)
  return { funcionarias: dados, loading, error }
}

/**
 * Horários indisponíveis para um atendimento de `duracaoMin` minutos.
 * O servidor considera a duração dos agendamentos já existentes — um
 * serviço de 2h bloqueia os dois slots que ele ocupa, não só o primeiro.
 */
export function useHorariosOcupados(funcionariaId, data, duracaoMin = 60, reloadToken = 0) {
  // Guarda para qual consulta a resposta vale. Assim os horários de um dia nunca
  // aparecem em outro, e atualizar o mesmo dia não pisca a tela.
  const [resposta, setResposta] = useState({ chave: null, ocupados: [], error: null })
  const chave = funcionariaId && data ? `${funcionariaId}|${data}|${duracaoMin}` : null
  const [focusTick, setFocusTick] = useState(0)

  // Recarrega quando o usuário volta para a aba/app (ex.: cancelou em outro lugar)
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState !== 'hidden') setFocusTick(t => t + 1)
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [])

  useEffect(() => {
    if (!chave) return
    let cancelled = false
    supabase
      .rpc('horarios_ocupados', {
        p_funcionaria_id: funcionariaId,
        p_data: data,
        p_duracao_min: duracaoMin || 60,
      })
      .then(({ data: rows, error: err }) => {
        if (cancelled) return
        if (err) {
          // Se os horários deste dia já estão na tela, uma falha ao atualizar não os apaga
          setResposta(r => (r.chave === chave && !r.error)
            ? r
            : { chave, ocupados: [], error: 'Não foi possível carregar os horários.' })
        } else {
          setResposta({ chave, ocupados: (rows ?? []).map(h => String(h).slice(0, 5)), error: null })
        }
      })
    return () => { cancelled = true }
  }, [chave, funcionariaId, data, duracaoMin, reloadToken, focusTick])

  const valida = resposta.chave === chave
  return {
    ocupados: valida ? resposta.ocupados : VAZIO,
    loading: chave !== null && !valida,
    error: valida ? resposta.error : null,
    refetch: () => setFocusTick(t => t + 1),
  }
}

export async function criarAgendamento({
  funcionariaId,
  servicos,          // array de serviços: [{ id, nome, duracao_min, preco }]
  clienteNome,
  clientePhone,
  data,
  hora,
}) {
  const lista = servicos ?? []
  if (lista.length === 0) throw new Error('Selecione ao menos um serviço.')

  // Uma única chamada: o servidor valida os dados, checa conflito de horário
  // considerando a duração e grava agendamento + serviços na mesma transação.
  const { data: novoId, error } = await supabase.rpc('criar_agendamento', {
    p_funcionaria_id: funcionariaId,
    p_servico_ids: lista.map(s => s.id),
    p_cliente_nome: clienteNome,
    p_cliente_phone: soDigitos(clientePhone),
    p_data: data,
    p_hora: hora,
  })

  if (error) throw new Error(limparErro(error.message))

  // Cria o evento no Google Calendar (não bloqueia o agendamento se falhar).
  // Só o ID é enviado: a função lê nome, serviços e horário direto do banco,
  // então não adianta alguém chamá-la com dados inventados.
  supabase.functions
    .invoke('google-calendar', { body: { agendamentoId: novoId } })
    .catch(err => console.warn('Google Calendar sync falhou:', err))

  return novoId
}

export function useAgendamentosCliente(phone) {
  const [agendamentos, setAgendamentos] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!phone) { setAgendamentos([]); return }
    let cancelled = false
    setLoading(true)
    setError(null)
    supabase
      .rpc('meus_agendamentos', { p_phone: soDigitos(phone) })
      .then(({ data: rows, error: err }) => {
        if (cancelled) return
        if (err) setError('Não foi possível carregar seus agendamentos.')
        else setAgendamentos(rows ?? [])
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [phone, tick])

  return { agendamentos, loading, error, refetch: () => setTick(t => t + 1) }
}

/** Cancela um agendamento. O telefone precisa bater com o do cadastro. */
export async function cancelarAgendamento(id, phone) {
  const { data: gcalEventId, error } = await supabase.rpc('cancelar_agendamento', {
    p_id: id,
    p_phone: soDigitos(phone),
  })
  if (error) throw new Error(limparErro(error.message))

  // Remove o evento do Google Calendar (fire-and-forget)
  if (gcalEventId) {
    supabase.functions
      .invoke('google-calendar', {
        body: { action: 'delete', agendamentoId: id },
      })
      .catch(err => console.warn('Google Calendar delete falhou:', err))
  }
}

// ─── Área do salão ──────────────────────────────────────────────────────────

// A senha é enviada UMA vez, no login. O servidor devolve um token de sessão
// aleatório (válido por 12 h) e é ele que autoriza as demais consultas — por
// isso os hooks abaixo recebem `senha`, mas o valor é o token.

export const EVENTO_SESSAO_EXPIRADA = 'agenda:sessao-expirada'

/**
 * Confere a senha no servidor. Devolve o token de sessão, ou null se a senha
 * estiver errada. Lança erro quando o login está bloqueado por excesso de
 * tentativas ou quando a senha ainda não foi definida.
 */
export async function entrarNaAgenda(senha) {
  const { data, error } = await supabase.rpc('agenda_login', { p_senha: senha })
  if (error) {
    // Mensagens escritas por nós no banco têm código P0001; o resto é falha técnica.
    if (error.code === 'P0001') throw new Error(limparErro(error.message))
    throw new Error('Não foi possível validar a senha. Tente de novo.')
  }
  return typeof data === 'string' && data ? data : null
}

/** Encerra a sessão no servidor (o token deixa de valer). */
export function sairDaAgenda(token) {
  if (!token) return
  supabase.rpc('agenda_logout', { p_token: token }).then(() => {}, () => {})
}

// O servidor responde "Senha incorreta." quando o token venceu ou foi revogado.
function sessaoExpirou(err) {
  const expirou = String(err?.message ?? '').includes('Senha incorreta')
  if (expirou) window.dispatchEvent(new Event(EVENTO_SESSAO_EXPIRADA))
  return expirou
}

export function useAgendaDoDia(senha, funcionariaId, data) {
  const [agendamentos, setAgendamentos] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!senha || !funcionariaId || !data) {
      setAgendamentos([])
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)
    supabase
      .rpc('agenda_do_dia', {
        p_senha: senha,
        p_funcionaria_id: funcionariaId,
        p_data: data,
      })
      .then(({ data: rows, error: err }) => {
        if (cancelled) return
        if (err && sessaoExpirou(err)) return
        if (err) setError('Não foi possível carregar a agenda.')
        else setAgendamentos(rows ?? [])
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [senha, funcionariaId, data, tick])

  const refetch = useCallback(() => setTick(t => t + 1), [])

  return { agendamentos, loading, error, refetch }
}

function isMissingRpcError(err, fnName) {
  if (!err) return false
  const msg = String(err.message ?? '')
  return err.code === 'PGRST202' || msg.includes(fnName)
}

/**
 * Visão consolidada do dia (todas as profissionais + ganhos).
 * Se a migração nova ainda não tiver sido rodada no banco, faz fallback
 * automático consultando `agenda_do_dia` de cada profissional ativa.
 */
export function usePainelDoDia(senha, data, funcionarias = []) {
  const [agendamentos, setAgendamentos] = useState([])
  const [canceladosDia, setCanceladosDia] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!senha || !data) {
      setAgendamentos([])
      setCanceladosDia(0)
      return
    }
    let cancelled = false
    setLoading(true)
    setError(null)

    async function carregar() {
      const { data: res, error: err } = await supabase.rpc('painel_do_dia', {
        p_senha: senha,
        p_data: data,
      })

      if (!err && res) {
        if (cancelled) return
        setAgendamentos(res.agendamentos ?? [])
        setCanceladosDia(Number(res.cancelados_dia ?? 0))
        setLoading(false)
        return
      }

      if (err && sessaoExpirou(err)) return

      // Fallback transparente caso o SQL novo ainda não tenha sido aplicado
      if (isMissingRpcError(err, 'painel_do_dia') && funcionarias.length > 0) {
        const respostas = await Promise.all(
          funcionarias.map(f =>
            supabase.rpc('agenda_do_dia', {
              p_senha: senha,
              p_funcionaria_id: f.id,
              p_data: data,
            })
          )
        )
        if (cancelled) return
        const falha = respostas.find(r => r.error)
        if (falha?.error) {
          setError('Não foi possível carregar os agendamentos do dia.')
        } else {
          const todos = respostas
            .flatMap((r, idx) =>
              (r.data ?? []).map(ag => ({
                ...ag,
                funcionaria_id: ag.funcionaria_id ?? funcionarias[idx]?.id,
              }))
            )
            .sort((a, b) => String(a.hora ?? '').localeCompare(String(b.hora ?? '')))
          setAgendamentos(todos)
          setCanceladosDia(0)
        }
        setLoading(false)
        return
      }

      if (!cancelled) {
        if (!isMissingRpcError(err, 'painel_do_dia')) {
          setError('Não foi possível carregar os agendamentos do dia.')
        }
        setLoading(false)
      }
    }

    carregar()
    return () => { cancelled = true }
  }, [senha, data, funcionarias, tick])

  const refetch = useCallback(() => setTick(t => t + 1), [])

  return { agendamentos, canceladosDia, loading, error, refetch }
}

/** Dashboard financeiro e métricas de clientes do mês escolhido. */
export function useFinanceiroMes(senha, ano, mes, enabled = true) {
  const [dados, setDados] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [needsMigration, setNeedsMigration] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!senha || !ano || !mes || !enabled) return
    let cancelled = false
    setLoading(true)
    setError(null)
    setNeedsMigration(false)

    supabase
      .rpc('painel_financeiro_mes', {
        p_senha: senha,
        p_ano: ano,
        p_mes: mes,
      })
      .then(({ data: res, error: err }) => {
        if (cancelled) return
        if (err) {
          if (sessaoExpirou(err)) return
          if (isMissingRpcError(err, 'painel_financeiro_mes')) {
            setNeedsMigration(true)
          } else {
            setError('Não foi possível carregar o resumo financeiro deste mês.')
          }
        } else {
          setDados(res)
        }
        setLoading(false)
      })

    return () => { cancelled = true }
  }, [senha, ano, mes, enabled, tick])

  const refetch = useCallback(() => setTick(t => t + 1), [])

  return { dados, loading, error, needsMigration, refetch }
}

/** Faturamento de um intervalo de datas escolhido no painel (ISO yyyy-mm-dd). */
export async function buscarFinanceiroPeriodo(senha, inicio, fim) {
  const { data, error } = await supabase.rpc('painel_financeiro_periodo', {
    p_senha: senha,
    p_inicio: inicio,
    p_fim: fim,
  })
  if (error) {
    if (sessaoExpirou(error)) throw new Error('Sua sessão expirou. Entre de novo no painel.')
    if (error.code === 'P0001') throw new Error(limparErro(error.message))
    throw new Error('Não foi possível calcular o faturamento deste período.')
  }
  return data
}

/** Desmarca um horário diretamente pela área do salão. */
export async function cancelarAgendamentoSalao(senha, id) {
  const { data: gcalEventId, error } = await supabase.rpc('cancelar_agendamento_salao', {
    p_senha: senha,
    p_id: id,
  })
  if (error) {
    if (sessaoExpirou(error)) throw new Error('Sua sessão expirou. Entre de novo no painel.')
    if (isMissingRpcError(error, 'cancelar_agendamento_salao')) {
      throw new Error('Execute a nova migração SQL no Supabase para liberar horários pelo painel.')
    }
    throw new Error(limparErro(error.message))
  }

  if (gcalEventId) {
    supabase.functions
      .invoke('google-calendar', {
        body: { action: 'delete', agendamentoId: id },
      })
      .catch(err => console.warn('Google Calendar delete falhou:', err))
  }
}

// Mensagens do Postgres chegam como "...: mensagem" — mostramos só a parte útil.
function limparErro(msg) {
  if (!msg) return 'Não foi possível concluir. Tente de novo.'
  return msg.replace(/^.*\bERROR:\s*/i, '').trim()
}

export { toLocalISODate }
