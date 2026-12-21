-- ============================================================================
--  Endurecimento de segurança
--
--  Depende de: 20260726120000_seguranca_rpc.sql e
--              20261221120000_painel_financeiro.sql (rode-as antes).
--
--  1. Painel do salão: a senha passa a ser usada UMA vez, no login, que devolve
--     um token de sessão aleatório (12 h). As demais funções recebem o token.
--     Tentativas erradas são contadas e bloqueiam novos logins.
--  2. A senha padrão "agenda123" é removida: o painel fica fechado até que uma
--     senha nova seja definida com `select definir_senha_agenda('...')`.
--  3. `criar_agendamento`: só aceita horas cheias, checa sobreposição por
--     intervalo (não por igualdade) e limita o volume de reservas.
--  4. `cancelar_agendamento`: a cliente não cancela atendimento que já passou.
--  5. Privilégios de tabela reduzidos ao mínimo para `anon`/`authenticated`.
--
--  IMPORTANTE: publique o site novo junto com esta migração — o site antigo
--  não sabe usar o token de sessão e não consegue entrar no painel.
-- ============================================================================

-- ─────────────────────────────────────────────────────────────
--  1. Sessões e tentativas de login do painel
-- ─────────────────────────────────────────────────────────────

-- Guarda só o hash (SHA-256) do token: quem ler a tabela não consegue usá-lo.
create table if not exists agenda_sessoes (
  token_hash text primary key,
  criada_em  timestamptz not null default now(),
  expira_em  timestamptz not null
);

create table if not exists agenda_tentativas (
  id bigint generated always as identity primary key,
  em timestamptz not null default now()
);

create index if not exists agenda_tentativas_em_idx on agenda_tentativas (em);

-- RLS ligado e nenhuma policy: invisíveis pela API pública.
alter table agenda_sessoes    enable row level security;
alter table agenda_tentativas enable row level security;

-- ─────────────────────────────────────────────────────────────
--  2. Senha do painel
-- ─────────────────────────────────────────────────────────────

-- Remove a senha padrão publicada no README. Se ela ainda estiver em uso, o
-- painel fica fechado até alguém rodar `select definir_senha_agenda('...')`.
delete from app_config
 where chave = 'agenda_senha'
   and valor = extensions.crypt('agenda123', valor);

create or replace function definir_senha_agenda(p_nova text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if p_nova is null or length(p_nova) < 10 then
    raise exception 'A senha precisa ter pelo menos 10 caracteres.';
  end if;

  insert into app_config (chave, valor)
  values ('agenda_senha', crypt(p_nova, gen_salt('bf', 10)))
  on conflict (chave) do update set valor = excluded.valor;

  -- Trocar a senha derruba quem estava logado e zera o bloqueio.
  delete from agenda_sessoes;
  delete from agenda_tentativas;

  return 'Senha do painel atualizada. As sessões abertas foram encerradas.';
end;
$$;

-- Só o dono do banco (SQL Editor) pode trocar a senha.
revoke all on function definir_senha_agenda(text) from public, anon, authenticated;

-- Login: confere a senha e devolve um token de sessão (ou NULL se errada).
-- O tipo de retorno mudou (boolean -> text), por isso o drop.
drop function if exists agenda_login(text);

create function agenda_login(p_senha text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash  text;
  v_token text;
begin
  -- Um login por vez: impede que tentativas em paralelo furem o limite abaixo.
  perform pg_advisory_xact_lock(hashtext('agenda_login'));

  select valor into v_hash from app_config where chave = 'agenda_senha';
  if v_hash is null then
    raise exception 'A senha do painel ainda não foi definida. Peça a quem administra o sistema para defini-la.';
  end if;

  if (select count(*) from agenda_tentativas
       where em > now() - interval '15 minutes') >= 10 then
    raise exception 'Muitas tentativas incorretas. Aguarde 15 minutos e tente de novo.';
  end if;

  if crypt(coalesce(p_senha, ''), v_hash) <> v_hash then
    -- Sem `raise` aqui: uma exceção desfaria este insert e a tentativa
    -- não seria contada.
    insert into agenda_tentativas default values;
    return null;
  end if;

  delete from agenda_sessoes    where expira_em < now();
  delete from agenda_tentativas where em < now() - interval '1 day';

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into agenda_sessoes (token_hash, expira_em)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), now() + interval '12 hours');

  return v_token;
end;
$$;

-- Encerra a sessão (botão "Sair").
create or replace function agenda_logout(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from agenda_sessoes
   where token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex');
$$;

-- As funções do painel (agenda_do_dia, painel_do_dia, painel_financeiro_mes,
-- cancelar_agendamento_salao) continuam chamando `senha_agenda_ok(p_senha)`.
-- A partir daqui o valor recebido é o TOKEN DE SESSÃO, não a senha: a checagem
-- vira uma busca por hash — rápida, sem bcrypt e sem `pg_sleep`, que permitia
-- travar o banco com muitas chamadas simultâneas. Adivinhar um token de
-- 256 bits é inviável, então não há o que limitar aqui.
create or replace function senha_agenda_ok(p_senha text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from agenda_sessoes
     where token_hash = encode(sha256(convert_to(coalesce(p_senha, ''), 'UTF8')), 'hex')
       and expira_em > now()
  );
$$;

revoke all on function senha_agenda_ok(text) from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
--  3. Criar agendamento — grade de horários, sobreposição e limites
-- ─────────────────────────────────────────────────────────────

create or replace function criar_agendamento(
  p_funcionaria_id uuid,
  p_servico_ids    uuid[],
  p_cliente_nome   text,
  p_cliente_phone  text,
  p_data           date,
  p_hora           time
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := regexp_replace(coalesce(p_cliente_phone, ''), '\D', '', 'g');
  -- Tira caracteres de controle e junta espaços repetidos.
  v_nome  text := btrim(regexp_replace(
                    regexp_replace(coalesce(p_cliente_nome, ''), '[[:cntrl:]]', ' ', 'g'),
                    '\s+', ' ', 'g'));
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_agora time := (now() at time zone 'America/Sao_Paulo')::time;
  v_dur     integer;
  v_qtd     integer;
  v_pedidos integer;
  v_id      uuid;
begin
  if p_servico_ids is null or array_length(p_servico_ids, 1) is null then
    raise exception 'Selecione ao menos um serviço.';
  end if;
  if array_length(p_servico_ids, 1) > 20 then
    raise exception 'Serviços demais em um único agendamento.';
  end if;
  if length(v_nome) < 3 then
    raise exception 'Informe seu nome completo.';
  end if;
  if length(v_nome) > 80 or v_nome ~ '[<>]' then
    raise exception 'Informe um nome válido (até 80 caracteres).';
  end if;
  if length(v_phone) not in (10, 11) then
    raise exception 'Informe um WhatsApp válido com DDD.';
  end if;
  if p_data is null or p_hora is null then
    raise exception 'Escolha o dia e o horário.';
  end if;
  if p_hora < time '06:00' or p_hora > time '22:00' then
    raise exception 'Horário fora do funcionamento do salão.';
  end if;
  -- Só horas cheias. Sem isso, "09:30" ou "09:00:01" escapavam da checagem
  -- de conflito e geravam atendimentos sobrepostos.
  if p_hora <> date_trunc('hour', p_hora::interval)::time then
    raise exception 'Horário inválido. Escolha um dos horários oferecidos.';
  end if;
  if p_data < v_hoje or (p_data = v_hoje and p_hora <= v_agora) then
    raise exception 'Este horário já passou. Escolha outro.';
  end if;
  if p_data > v_hoje + 180 then
    raise exception 'Só é possível agendar com até 6 meses de antecedência.';
  end if;

  if not exists (select 1 from funcionarias where id = p_funcionaria_id and ativa) then
    raise exception 'Profissional indisponível.';
  end if;

  select count(distinct t.sid)::int
    into v_pedidos
    from unnest(p_servico_ids) as t(sid);

  select count(*)::int, coalesce(sum(duracao_min), 0)::int
    into v_qtd, v_dur
    from servicos
   where id = any (p_servico_ids) and ativo = true;

  if v_qtd <> v_pedidos then
    raise exception 'Um dos serviços escolhidos não está mais disponível.';
  end if;

  v_dur := greatest(v_dur, 15);

  -- ── Limites contra reservas em massa ──────────────────────────────────────
  -- Por telefone: no máximo 5 horários futuros em aberto.
  if (select count(*)
        from agendamentos a
       where a.cliente_phone = v_phone
         and a.status = 'confirmado'
         and (a.data > v_hoje or (a.data = v_hoje and a.hora > v_agora))) >= 5 then
    raise exception 'Este número já tem 5 horários marcados. Cancele um deles ou fale com o salão.';
  end if;
  -- Geral: freia um script que troca de telefone a cada pedido.
  if (select count(*) from agendamentos
       where created_at > now() - interval '10 minutes') >= 20
     or (select count(*) from agendamentos
          where created_at > now() - interval '24 hours') >= 150 then
    raise exception 'Muitos agendamentos em pouco tempo. Tente de novo em alguns minutos ou fale com o salão.';
  end if;

  -- Serializa as reservas desta profissional neste dia.
  perform pg_advisory_xact_lock(hashtext(p_funcionaria_id::text || p_data::text));

  -- Sobreposição por intervalo: [início, início + duração) contra cada
  -- atendimento confirmado. Em `interval` para não "dar a volta" à meia-noite.
  if exists (
    select 1
      from agendamentos a
     where a.funcionaria_id = p_funcionaria_id
       and a.data           = p_data
       and a.status         = 'confirmado'
       and a.hora::interval < p_hora::interval + make_interval(mins => v_dur)
       and p_hora::interval < a.hora::interval + make_interval(mins => duracao_agendamento(a.id))
  ) then
    raise exception 'Este horário acabou de ser reservado. Escolha outro.';
  end if;

  insert into agendamentos
    (funcionaria_id, servico_id, cliente_nome, cliente_phone, data, hora, status)
  values
    (p_funcionaria_id, p_servico_ids[1], v_nome, v_phone, p_data, p_hora, 'confirmado')
  returning id into v_id;

  insert into agendamento_servicos (agendamento_id, servico_id, preco_registrado)
  select distinct v_id, s.id, s.preco
    from servicos s
   where s.id = any (p_servico_ids)
  on conflict (agendamento_id, servico_id) do nothing;

  return v_id;
exception
  when unique_violation then
    raise exception 'Este horário acabou de ser reservado. Escolha outro.';
end;
$$;

-- ─────────────────────────────────────────────────────────────
--  4. Cancelar pela cliente — só atendimentos que ainda não aconteceram
--     (cancelar um horário passado alterava o histórico financeiro)
-- ─────────────────────────────────────────────────────────────

create or replace function cancelar_agendamento(p_id uuid, p_phone text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gcal  text;
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_agora time := (now() at time zone 'America/Sao_Paulo')::time;
begin
  update agendamentos
     set status = 'cancelado'
   where id     = p_id
     and status = 'confirmado'
     and cliente_phone = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
     and (data > v_hoje or (data = v_hoje and hora > v_agora))
  returning gcal_event_id into v_gcal;

  if not found then
    raise exception 'Agendamento não encontrado para este número, ou o horário já passou.';
  end if;
  return v_gcal;
end;
$$;

-- ─────────────────────────────────────────────────────────────
--  5. Privilégios mínimos
-- ─────────────────────────────────────────────────────────────

-- O Supabase concede tudo (inclusive DELETE e TRUNCATE) a `anon` em toda
-- tabela nova de `public`. O RLS já barrava, mas não há motivo para manter.
revoke all on agendamentos, agendamento_servicos, app_config,
              agenda_sessoes, agenda_tentativas
  from public, anon, authenticated;

-- Catálogo: somente leitura, e só do que está ativo.
revoke all on funcionarias, servicos from public, anon, authenticated;
grant select on funcionarias, servicos to anon, authenticated;

drop policy if exists "funcionarias_select" on funcionarias;
create policy "funcionarias_select"
  on funcionarias for select using (ativa);

drop policy if exists "servicos_select" on servicos;
create policy "servicos_select"
  on servicos for select using (ativo);

grant execute on function agenda_login(text)  to anon, authenticated;
grant execute on function agenda_logout(text) to anon, authenticated;

notify pgrst, 'reload schema';
