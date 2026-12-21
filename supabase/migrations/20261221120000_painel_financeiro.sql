-- ============================================================================
--  Painel de Gestão & Financeiro do Salão
--
--  Adiciona:
--  1. Registro do preço praticado no momento do agendamento (`preco_registrado`),
--     preservando o histórico financeiro caso a tabela de preços mude no futuro.
--  2. `painel_do_dia(p_senha, p_data)` — visão consolidada de todas as
--     profissionais no dia, com valor de cada atendimento e histórico da cliente.
--  3. `painel_financeiro_mes(p_senha, p_ano, p_mes)` — resumo financeiro mensal,
--     ganhos realizados vs. previstos, clientes ativas, recorrentes, novas,
--     ranking por profissional, serviços mais pedidos e clientes fiéis.
--  4. `cancelar_agendamento_salao(p_senha, p_id)` — permite que a equipe libere
--     um horário diretamente pelo painel quando uma cliente avisa por telefone.
-- ============================================================================

-- ─────────────────────────────────────────────────────────────
--  1. Preço histórico em `agendamento_servicos` e índices
-- ─────────────────────────────────────────────────────────────

alter table agendamento_servicos
  add column if not exists preco_registrado numeric(10, 2);

update agendamento_servicos js
   set preco_registrado = s.preco
  from servicos s
 where s.id = js.servico_id
   and js.preco_registrado is null;

create index if not exists agendamentos_data_status_idx
  on agendamentos (data, status);

create index if not exists agendamentos_phone_status_idx
  on agendamentos (cliente_phone, status);

-- ─────────────────────────────────────────────────────────────
--  2. Valor total de um agendamento (soma dos serviços)
-- ─────────────────────────────────────────────────────────────

create or replace function valor_agendamento(p_id uuid)
returns numeric(10, 2)
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select sum(coalesce(js.preco_registrado, s.preco))::numeric(10, 2)
       from agendamento_servicos js
       join servicos s on s.id = js.servico_id
      where js.agendamento_id = p_id),
    (select s.preco::numeric(10, 2)
       from agendamentos a
       join servicos s on s.id = a.servico_id
      where a.id = p_id),
    0::numeric(10, 2)
  );
$$;

revoke all on function valor_agendamento(uuid) from public, anon, authenticated;

-- Atualiza `criar_agendamento` para gravar `preco_registrado` no momento da reserva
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
  v_nome  text := btrim(coalesce(p_cliente_nome, ''));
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
  if length(v_nome) < 3 then
    raise exception 'Informe seu nome completo.';
  end if;
  if length(v_phone) not in (10, 11) then
    raise exception 'Informe um WhatsApp válido com DDD.';
  end if;
  if p_hora < time '06:00' or p_hora > time '22:00' then
    raise exception 'Horário fora do funcionamento do salão.';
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

  perform pg_advisory_xact_lock(hashtext(p_funcionaria_id::text || p_data::text));

  if exists (
    select 1 from horarios_ocupados(p_funcionaria_id, p_data, v_dur) h where h = p_hora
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
--  3. Visão consolidada do dia (todas as profissionais + ganhos)
-- ─────────────────────────────────────────────────────────────

create or replace function painel_do_dia(
  p_senha text,
  p_data  date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cancelados integer;
  v_lista      jsonb;
begin
  if not senha_agenda_ok(p_senha) then
    raise exception 'Senha incorreta.';
  end if;

  select count(*)::int
    into v_cancelados
    from agendamentos
   where data   = p_data
     and status = 'cancelado';

  select coalesce(jsonb_agg(x order by x ->> 'hora', x ->> 'cliente_nome'), '[]'::jsonb)
    into v_lista
    from (
      select jsonb_build_object(
               'id',                   a.id,
               'data',                 a.data,
               'hora',                 a.hora,
               'status',               a.status,
               'cliente_nome',         a.cliente_nome,
               'cliente_phone',        a.cliente_phone,
               'funcionaria_id',       a.funcionaria_id,
               'funcionarias',         to_jsonb(f),
               'valor_total',          valor_agendamento(a.id),
               'duracao_min',          duracao_agendamento(a.id),
               'total_visitas_cliente', (
                 select count(*)::int
                   from agendamentos h
                  where h.cliente_phone = a.cliente_phone
                    and h.status        = 'confirmado'
               ),
               'agendamento_servicos', coalesce((
                 select jsonb_agg(
                          jsonb_build_object(
                            'servicos',
                            to_jsonb(s) || jsonb_build_object('preco', coalesce(js.preco_registrado, s.preco))
                          )
                        )
                   from agendamento_servicos js
                   join servicos s on s.id = js.servico_id
                  where js.agendamento_id = a.id
               ), '[]'::jsonb),
               'servicos', (select to_jsonb(s) from servicos s where s.id = a.servico_id)
             ) as x
        from agendamentos a
        join funcionarias f on f.id = a.funcionaria_id
       where a.data   = p_data
         and a.status = 'confirmado'
    ) t;

  return jsonb_build_object(
    'data',           p_data,
    'cancelados_dia', coalesce(v_cancelados, 0),
    'agendamentos',   coalesce(v_lista, '[]'::jsonb)
  );
end;
$$;

-- ─────────────────────────────────────────────────────────────
--  4. Cancelar agendamento pelo painel do salão
-- ─────────────────────────────────────────────────────────────

create or replace function cancelar_agendamento_salao(
  p_senha text,
  p_id    uuid
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare v_gcal text;
begin
  if not senha_agenda_ok(p_senha) then
    raise exception 'Senha incorreta.';
  end if;

  update agendamentos
     set status = 'cancelado'
   where id     = p_id
     and status = 'confirmado'
  returning gcal_event_id into v_gcal;

  if not found then
    raise exception 'Agendamento não encontrado ou já desmarcado.';
  end if;

  return v_gcal;
end;
$$;

-- ─────────────────────────────────────────────────────────────
--  5. Dashboard Financeiro & Clientes do Mês
-- ─────────────────────────────────────────────────────────────

create or replace function painel_financeiro_mes(
  p_senha text,
  p_ano   integer,
  p_mes   integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inicio     date;
  v_fim        date;
  v_ant_inicio date;
  v_ant_fim    date;
  v_hoje       date := (now() at time zone 'America/Sao_Paulo')::date;
  v_agora      time := (now() at time zone 'America/Sao_Paulo')::time;
  v_ref_ativos date;
  v_res        jsonb;
begin
  if not senha_agenda_ok(p_senha) then
    raise exception 'Senha incorreta.';
  end if;

  if p_mes is null or p_mes < 1 or p_mes > 12 or p_ano is null or p_ano < 2020 or p_ano > 2100 then
    raise exception 'Mês ou ano inválido.';
  end if;

  v_inicio     := make_date(p_ano, p_mes, 1);
  v_fim        := (v_inicio + interval '1 month - 1 day')::date;
  v_ant_inicio := (v_inicio - interval '1 month')::date;
  v_ant_fim    := (v_inicio - interval '1 day')::date;
  v_ref_ativos := case when v_fim < v_hoje then v_fim else v_hoje end;

  with confirmados_mes as (
    select a.id,
           a.funcionaria_id,
           a.cliente_nome,
           a.cliente_phone,
           a.data,
           a.hora,
           valor_agendamento(a.id) as valor,
           (a.data < v_hoje or (a.data = v_hoje and a.hora <= v_agora)) as ja_realizado
      from agendamentos a
     where a.status = 'confirmado'
       and a.data between v_inicio and v_fim
  ),
  historico_clientes as (
    select a.cliente_phone,
           (array_agg(a.cliente_nome order by a.data desc, a.hora desc))[1] as nome,
           count(*)::int as total_visitas,
           count(*) filter (where a.data between v_inicio and v_fim)::int as visitas_mes,
           coalesce(sum(valor_agendamento(a.id)), 0)::numeric(10, 2) as total_gasto,
           min(a.data) as primeira_visita,
           max(a.data) as ultima_visita
      from agendamentos a
     where a.status = 'confirmado'
     group by a.cliente_phone
  ),
  itens_servico as (
    select a.id as agendamento_id,
           s.id as servico_id,
           s.nome,
           s.icone,
           coalesce(js.preco_registrado, s.preco)::numeric(10, 2) as preco
      from agendamentos a
      join agendamento_servicos js on js.agendamento_id = a.id
      join servicos s on s.id = js.servico_id
     where a.status = 'confirmado'
       and a.data between v_inicio and v_fim
    union all
    select a.id as agendamento_id,
           s.id as servico_id,
           s.nome,
           s.icone,
           s.preco::numeric(10, 2) as preco
      from agendamentos a
      join servicos s on s.id = a.servico_id
     where a.status = 'confirmado'
       and a.data between v_inicio and v_fim
       and not exists (
         select 1 from agendamento_servicos js where js.agendamento_id = a.id
       )
  )
  select jsonb_build_object(
    'ano', p_ano,
    'mes', p_mes,

    -- Financeiro do mês
    'receita_total',        coalesce((select sum(valor) from confirmados_mes), 0)::numeric(10, 2),
    'receita_realizada',    coalesce((select sum(valor) from confirmados_mes where ja_realizado), 0)::numeric(10, 2),
    'receita_prevista',     coalesce((select sum(valor) from confirmados_mes where not ja_realizado), 0)::numeric(10, 2),
    'ticket_medio',         coalesce((select round(avg(valor), 2) from confirmados_mes), 0)::numeric(10, 2),
    'receita_mes_anterior', coalesce((
      select sum(valor_agendamento(a.id))
        from agendamentos a
       where a.status = 'confirmado'
         and a.data between v_ant_inicio and v_ant_fim
    ), 0)::numeric(10, 2),

    -- Movimento e clientes
    'total_agendamentos', (select count(*)::int from confirmados_mes),
    'total_cancelados', (
      select count(*)::int
        from agendamentos a
       where a.status = 'cancelado'
         and a.data between v_inicio and v_fim
    ),
    'clientes_unicos_mes', (select count(distinct cliente_phone)::int from confirmados_mes),
    'clientes_novos_mes', (
      select count(*)::int
        from historico_clientes hc
       where hc.visitas_mes > 0
         and hc.primeira_visita between v_inicio and v_fim
    ),
    'clientes_recorrentes_mes', (
      select count(*)::int
        from historico_clientes hc
       where hc.visitas_mes > 0
         and hc.total_visitas >= 2
    ),
    'clientes_recorrentes_total', (
      select count(*)::int
        from historico_clientes hc
       where hc.total_visitas >= 2
    ),
    'clientes_ativos', (
      select count(distinct a.cliente_phone)::int
        from agendamentos a
       where a.status = 'confirmado'
         and a.data between (v_ref_ativos - 60) and greatest(v_ref_ativos, v_fim)
    ),

    -- Ganhos dia a dia do mês
    'por_dia', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'data',  d.dia::date,
                 'dia',   extract(day from d.dia)::int,
                 'qtd',   coalesce(ag.qtd, 0),
                 'total', coalesce(ag.total, 0)::numeric(10, 2)
               )
               order by d.dia
             )
        from generate_series(v_inicio, v_fim, interval '1 day') as d(dia)
        left join (
          select data, count(*)::int as qtd, sum(valor)::numeric(10, 2) as total
            from confirmados_mes
           group by data
        ) ag on ag.data = d.dia::date
    ), '[]'::jsonb),

    -- Ganhos por profissional no mês
    'por_funcionaria', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'id',            f.id,
                 'nome',          f.nome,
                 'initials',      f.initials,
                 'cor',           f.cor,
                 'especialidade', f.especialidade,
                 'qtd',           coalesce(cm.qtd, 0),
                 'total',         coalesce(cm.total, 0)::numeric(10, 2)
               )
               order by coalesce(cm.total, 0) desc, f.nome asc
             )
        from funcionarias f
        left join (
          select funcionaria_id, count(*)::int as qtd, sum(valor)::numeric(10, 2) as total
            from confirmados_mes
           group by funcionaria_id
        ) cm on cm.funcionaria_id = f.id
       where f.ativa = true or coalesce(cm.qtd, 0) > 0
    ), '[]'::jsonb),

    -- Serviços mais realizados no mês
    'por_servico', coalesce((
      select jsonb_agg(x order by (x ->> 'total')::numeric desc, (x ->> 'qtd')::int desc)
        from (
          select jsonb_build_object(
                   'id',    servico_id,
                   'nome',  nome,
                   'icone', icone,
                   'qtd',   count(*)::int,
                   'total', sum(preco)::numeric(10, 2)
                 ) as x
            from itens_servico
           group by servico_id, nome, icone
        ) s_agg
    ), '[]'::jsonb),

    -- Clientes fiéis / mais frequentes do salão
    'clientes_fieis', coalesce((
      select jsonb_agg(x)
        from (
          select jsonb_build_object(
                   'nome',          hc.nome,
                   'phone',         hc.cliente_phone,
                   'total_visitas', hc.total_visitas,
                   'visitas_mes',   hc.visitas_mes,
                   'total_gasto',   hc.total_gasto,
                   'ultima_visita', hc.ultima_visita,
                   'recorrente',    (hc.total_visitas >= 2)
                 ) as x
            from historico_clientes hc
           order by hc.total_visitas desc, hc.ultima_visita desc
           limit 12
        ) c_agg
    ), '[]'::jsonb)
  ) into v_res;

  return v_res;
end;
$$;

-- ─────────────────────────────────────────────────────────────
--  6. Permissões das novas RPCs
-- ─────────────────────────────────────────────────────────────

grant execute on function painel_do_dia(text, date)                      to anon, authenticated;
grant execute on function cancelar_agendamento_salao(text, uuid)         to anon, authenticated;
grant execute on function painel_financeiro_mes(text, integer, integer)  to anon, authenticated;

notify pgrst, 'reload schema';
