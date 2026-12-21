/*
 * SETUP — siga estes passos antes de usar esta função:
 *
 * 1. Crie um projeto no Google Cloud Console (console.cloud.google.com)
 *    • Ative a API "Google Calendar API"
 *    • Crie uma Conta de Serviço (IAM & Admin → Service Accounts)
 *    • Gere uma chave JSON para a conta de serviço
 *
 * 2. Compartilhe a agenda do salão com a conta de serviço:
 *    • No Google Agenda, abra as configurações da agenda
 *    • Em "Compartilhar com pessoas específicas", adicione o e-mail da
 *      conta de serviço (formato: nome@projeto.iam.gserviceaccount.com)
 *    • Permissão: "Fazer alterações nos eventos"
 *
 * 3. Copie o ID da agenda:
 *    • Configurações da agenda → Integrar agenda → "ID da agenda"
 *    • Geralmente é um e-mail (ex: salaoxyz@gmail.com) ou uma string longa
 *
 * 4. Configure os secrets no Supabase:
 *    supabase secrets set GOOGLE_SERVICE_ACCOUNT_JSON='<conteúdo do JSON da chave>'
 *    supabase secrets set GOOGLE_CALENDAR_ID='<ID da agenda>'
 *
 * 5. Faça o deploy da função:
 *    supabase functions deploy google-calendar
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function b64url(buf: ArrayBuffer): string {
  let s = ''
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

function b64urlStr(str: string): string {
  return btoa(unescape(encodeURIComponent(str)))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

async function buildJWT(email: string, privateKeyPem: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  const header  = b64urlStr(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const payload = b64urlStr(JSON.stringify({
    iss: email,
    scope: 'https://www.googleapis.com/auth/calendar',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }))
  const input = `${header}.${payload}`

  const pemBody  = privateKeyPem.replace(/-----[A-Z ]+-----/g, '').replace(/\s/g, '')
  const keyBytes = Uint8Array.from(atob(pemBody), c => c.charCodeAt(0))

  const key = await crypto.subtle.importKey(
    'pkcs8', keyBytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false, ['sign'],
  )
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(input))
  return `${input}.${b64url(sig)}`
}

async function getAccessToken(jwt: string): Promise<string> {
  const res  = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  })
  const json = await res.json()
  if (!json.access_token) throw new Error(`Falha OAuth: ${JSON.stringify(json)}`)
  return json.access_token
}

const pad = (n: number) => String(n).padStart(2, '0')

// Monta a string "wall-clock" (sem fuso) para uma data/hora local de São Paulo,
// somando `addMin` minutos. Usa aritmética em UTC para NÃO depender do fuso do
// servidor (o runtime do Edge roda em UTC) — assim o horário enviado ao Google
// é exatamente o que o cliente escolheu.
function localDateTime(Y: number, M: number, D: number, h: number, m: number, addMin = 0): string {
  const d = new Date(Date.UTC(Y, M - 1, D, h, m))
  d.setUTCMinutes(d.getUTCMinutes() + addMin)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:00`
}

// (11) 99999-9999
function formatPhone(raw: string): string {
  const d = (raw ?? '').replace(/\D/g, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return raw
}

// 105 -> "1h45" | 45 -> "45min"
function formatDuracao(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (h === 0) return `${m}min`
  return m === 0 ? `${h}h` : `${h}h${pad(m)}`
}

function formatBRL(valor: number): string {
  return `R$ ${valor.toFixed(2).replace('.', ',')}`
}

async function getToken(): Promise<string> {
  const saJson = Deno.env.get('GOOGLE_SERVICE_ACCOUNT_JSON')
  if (!saJson) throw new Error('Secret GOOGLE_SERVICE_ACCOUNT_JSON não configurado')
  const sa  = JSON.parse(saJson)
  const jwt = await buildJWT(sa.client_email, sa.private_key)
  return getAccessToken(jwt)
}

// ─── Segurança ───────────────────────────────────────────────────────────────
// Esta função é pública (verify_jwt = false), então NÃO confia em nada que vem
// do navegador além do ID do agendamento:
//   • os dados do evento (nome, telefone, serviços, horário) são lidos do banco;
//   • só cria evento para agendamento confirmado que ainda não tem evento;
//   • só apaga o evento de um agendamento que já está cancelado no banco.
// Assim, quem chamar a função direto não consegue criar eventos falsos nem
// apagar eventos de atendimentos válidos.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const PENDENTE = 'pendente'   // marca "evento sendo criado" (evita duplicar)

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

// O Google Agenda interpreta HTML na descrição: tira < > e caracteres de controle.
function limpar(v: unknown, max = 120): string {
  return String(v ?? '').replace(/[<>\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

function db() {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY ausentes')
  const headers = { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }
  return {
    async get(query: string) {
      const res = await fetch(url + '/rest/v1/agendamentos?' + query, { headers })
      if (!res.ok) throw new Error('Leitura do agendamento falhou: ' + (await res.text()))
      return await res.json() as Record<string, any>[]
    },
    // Devolve as linhas alteradas (vazio = o filtro não casou com nenhuma).
    async patch(query: string, body: Record<string, unknown>) {
      const res = await fetch(url + '/rest/v1/agendamentos?' + query, {
        method: 'PATCH',
        headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error('Atualização do agendamento falhou: ' + (await res.text()))
      return await res.json() as Record<string, any>[]
    },
  }
}

async function apagarEvento(calendarId: string, eventId: string) {
  const token = await getToken()
  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(calendarId) +
      '/events/' + encodeURIComponent(eventId),
    { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } },
  )
  // 404/410 = já não existe: o resultado desejado é o mesmo.
  if (!res.ok && res.status !== 404 && res.status !== 410) {
    throw new Error('Google Calendar delete: ' + (await res.text()))
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  try {
    const body = await req.json().catch(() => null)

    // ── Limpeza diária: tira da agenda os eventos com mais de 30 dias ────────
    // Chamada pelo pg_cron. Não recebe parâmetros e só apaga o que a regra de
    // retenção já manda apagar, então chamá-la de fora não causa dano.
    if (body?.action === 'limpar') {
      const calId = Deno.env.get('GOOGLE_CALENDAR_ID')
      if (!calId) throw new Error('Secret GOOGLE_CALENDAR_ID não configurado')
      const banco = db()
      // "Hoje" em Brasília (UTC-3) menos 30 dias.
      const limite = new Date(Date.now() - 3 * 3600_000 - 30 * 86400_000).toISOString().slice(0, 10)
      const antigos = await banco.get(
        'data=lt.' + limite + '&gcal_event_id=not.is.null&gcal_event_id=neq.' + PENDENTE +
          '&select=id,gcal_event_id&order=data.asc&limit=40',
      )
      for (const ag of antigos) {
        await apagarEvento(calId, ag.gcal_event_id)
        await banco.patch('id=eq.' + ag.id, { gcal_event_id: null })
      }
      return json({ ok: true })
    }

    const id   = body?.agendamentoId
    if (typeof id !== 'string' || !UUID_RE.test(id)) {
      return json({ error: 'Pedido inválido.' }, 400)
    }

    const calendarId = Deno.env.get('GOOGLE_CALENDAR_ID')
    if (!calendarId) throw new Error('Secret GOOGLE_CALENDAR_ID não configurado')
    const banco = db()

    // ── Apagar o evento de um agendamento cancelado ───────────────────────────
    if (body.action === 'delete') {
      const [ag] = await banco.get('id=eq.' + id + '&select=status,gcal_event_id')
      if (!ag || ag.status !== 'cancelado' || !ag.gcal_event_id || ag.gcal_event_id === PENDENTE) {
        return json({ ok: true })   // nada a fazer (e nada a revelar)
      }
      await apagarEvento(calendarId, ag.gcal_event_id)
      await banco.patch('id=eq.' + id + '&status=eq.cancelado', { gcal_event_id: null })
      return json({ ok: true })
    }

    // ── Criar o evento de um agendamento confirmado ───────────────────────────
    // "Reserva" o agendamento primeiro: só passa se ele existe, está confirmado
    // e ainda não tem evento. Chamadas repetidas ou simultâneas param aqui.
    const reservado = await banco.patch(
      'id=eq.' + id + '&status=eq.confirmado&gcal_event_id=is.null',
      { gcal_event_id: PENDENTE },
    )
    if (reservado.length === 0) return json({ ok: true })

    let eventId: string | null = null
    try {
      const [ag] = await banco.get(
        'id=eq.' + id +
        '&select=data,hora,cliente_nome,cliente_phone,' +
        'funcionarias(nome),' +
        'principal:servicos!servico_id(nome,duracao_min,preco),' +
        'agendamento_servicos(preco_registrado,servicos(nome,duracao_min,preco))',
      )
      if (!ag) throw new Error('Agendamento sumiu durante a sincronização')

      const itens: { nome: string; duracao: number; preco: number }[] =
        (ag.agendamento_servicos ?? [])
          .filter((j: any) => j.servicos)
          .map((j: any) => ({
            nome:    limpar(j.servicos.nome),
            duracao: Number(j.servicos.duracao_min) || 0,
            preco:   Number(j.preco_registrado ?? j.servicos.preco) || 0,
          }))
      if (itens.length === 0 && ag.principal) {
        itens.push({
          nome:    limpar(ag.principal.nome),
          duracao: Number(ag.principal.duracao_min) || 0,
          preco:   Number(ag.principal.preco) || 0,
        })
      }

      const clienteNome  = limpar(ag.cliente_nome, 80)
      const duracaoTotal = Math.min(Math.max(itens.reduce((a, s) => a + s.duracao, 0), 15), 12 * 60)
      const precoTotal   = itens.reduce((a, s) => a + s.preco, 0)
      const [Y, M, D]    = String(ag.data).split('-').map(Number)
      const [h, m]       = String(ag.hora).split(':').map(Number)

      const descricao = [
        '👤 Cliente: ' + clienteNome,
        '📱 WhatsApp: ' + formatPhone(String(ag.cliente_phone ?? '')),
        '💇 Profissional: ' + limpar(ag.funcionarias?.nome),
        '',
        itens.length > 1 ? '✂️ Serviços:' : '✂️ Serviço:',
        itens.map(s => '   • ' + s.nome).join('\n'),
        '',
        '⏱️ Duração total: ' + formatDuracao(duracaoTotal),
        '💰 Total estimado: ' + formatBRL(precoTotal),
      ].join('\n')

      const token = await getToken()
      const gcRes = await fetch(
        'https://www.googleapis.com/calendar/v3/calendars/' + encodeURIComponent(calendarId) + '/events',
        {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            summary: clienteNome + ' — ' + itens.map(s => s.nome).join(', '),
            description: descricao,
            start: { dateTime: localDateTime(Y, M, D, h, m),               timeZone: 'America/Sao_Paulo' },
            end:   { dateTime: localDateTime(Y, M, D, h, m, duracaoTotal), timeZone: 'America/Sao_Paulo' },
          }),
        },
      )
      const gcJson = await gcRes.json()
      if (!gcRes.ok || !gcJson.id) throw new Error('Google Calendar: ' + JSON.stringify(gcJson))
      eventId = gcJson.id as string

      const [salvo] = await banco.patch('id=eq.' + id, { gcal_event_id: eventId })

      // Cancelaram enquanto o evento era criado: desfaz, para não sobrar evento órfão.
      if (salvo?.status === 'cancelado') {
        await apagarEvento(calendarId, eventId)
        await banco.patch('id=eq.' + id, { gcal_event_id: null })
      }
    } catch (err) {
      // Libera a reserva para uma nova tentativa (se o evento não chegou a existir).
      if (!eventId) {
        await banco.patch('id=eq.' + id + '&gcal_event_id=eq.' + PENDENTE, { gcal_event_id: null })
          .catch(() => {})
      }
      throw err
    }

    return json({ ok: true })
  } catch (err) {
    // O detalhe fica só no log do servidor; o navegador recebe uma mensagem genérica.
    console.error('google-calendar error:', err)
    return json({ error: 'Não foi possível sincronizar com a agenda.' }, 500)
  }
})
