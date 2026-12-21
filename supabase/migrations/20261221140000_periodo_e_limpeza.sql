-- ═══════════════════════════════════════════════════════════════
--  Faturamento por período + limpeza automática de dados pessoais
--
--  1. `painel_financeiro_periodo(p_senha, p_inicio, p_fim)` — resumo
--     financeiro de qualquer intervalo de datas escolhido no painel.
--  2. `limpar_dados_antigos()` — 30 dias depois do atendimento, apaga o
--     nome e o telefone da cliente. Data, profissional, serviços e valores
--     ficam: é o que o faturamento usa.
--  3. Agendamento diário (pg_cron) da limpeza, que também pede à Edge
--     Function `google-calendar` para apagar os eventos antigos da agenda.
--  4. `painel_financeiro_mes` deixa de contar registros anonimizados na
--     lista de clientes frequentes.
-- ═══════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────
--  1. Faturamento por período
-- ─────────────────────────────────────────────────────────────

create or replace function painel_financeiro_periodo(
  p_senha  text,
  p_inicio date,
  p_fim    date
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hoje  date := (now() at time zone 'America/Sao_Paulo')::date;
  v_agora time := (now() at time zone 'America/Sao_Paulo')::time;
  v_res   jsonb;
begin
  if not senha_agenda_ok(p_senha) then
    raise exception 'Senha incorreta.';
  end if;

  if p_inicio is null or p_fim is null or p_fim < p_inicio then
    raise exception 'Período inválido: a data final deve ser igual ou posterior à inicial.';
  end if;
  if p_inicio < date '2020-01-01' or p_fim - p_inicio > 1830 then
    raise exception 'Período inválido: escolha um intervalo de até 5 anos.';
  end if;

  with confirmados as (
    select a.id,
           a.funcionaria_id,
           a.data,
           valor_agendamento(a.id) as valor,
           (a.data < v_hoje or (a.data = v_hoje and a.hora <= v_agora)) as ja_realizado
      from agendamentos a
     where a.status = 'confirmado'
       and a.data between p_inicio and p_fim
  ),
  itens_servico as (
    select s.id as servico_id, s.nome, s.icone,
           coalesce(js.preco_registrado, s.preco)::numeric(10, 2) as preco
      from confirmados c
      join agendamento_servicos js on js.agendamento_id = c.id
      join servicos s on s.id = js.servico_id
    union all
    select s.id, s.nome, s.icone, s.preco::numeric(10, 2)
      from confirmados c
      join agendamentos a on a.id = c.id
      join servicos s on s.id = a.servico_id
     where not exists (select 1 from agendamento_servicos js where js.agendamento_id = c.id)
  )
  select jsonb_build_object(
    'inicio', p_inicio,
    'fim',    p_fim,
    'receita_total',     coalesce((select sum(valor) from confirmados), 0)::numeric(12, 2),
    'receita_realizada', coalesce((select sum(valor) from confirmados where ja_realizado), 0)::numeric(12, 2),
    'receita_prevista',  coalesce((select sum(valor) from confirmados where not ja_realizado), 0)::numeric(12, 2),
    'ticket_medio',      coalesce((select round(avg(valor), 2) from confirmados), 0)::numeric(12, 2),
    'total_agendamentos', (select count(*)::int from confirmados),
    'total_cancelados', (
      select count(*)::int from agendamentos a
       where a.status = 'cancelado' and a.data between p_inicio and p_fim
    ),
    'dias_com_atendimento', (select count(distinct data)::int from confirmados),

    'por_mes', coalesce((
      select jsonb_agg(x order by x ->> 'mes')
        from (
          select jsonb_build_object(
                   'mes',   to_char(date_trunc('month', data), 'YYYY-MM'),
                   'qtd',   count(*)::int,
                   'total', sum(valor)::numeric(12, 2)
                 ) as x
            from confirmados
           group by date_trunc('month', data)
        ) m
    ), '[]'::jsonb),

    'por_funcionaria', coalesce((
      select jsonb_agg(x order by (x ->> 'total')::numeric desc, x ->> 'nome')
        from (
          select jsonb_build_object(
                   'id', f.id, 'nome', f.nome, 'initials', f.initials, 'cor', f.cor,
                   'qtd', count(*)::int, 'total', sum(c.valor)::numeric(12, 2)
                 ) as x
            from confirmados c
            join funcionarias f on f.id = c.funcionaria_id
           group by f.id, f.nome, f.initials, f.cor
        ) fa
    ), '[]'::jsonb),

    'por_servico', coalesce((
      select jsonb_agg(x order by (x ->> 'total')::numeric desc, (x ->> 'qtd')::int desc)
        from (
          select jsonb_build_object(
                   'id', servico_id, 'nome', nome, 'icone', icone,
                   'qtd', count(*)::int, 'total', sum(preco)::numeric(12, 2)
                 ) as x
            from itens_servico
           group by servico_id, nome, icone
        ) sa
    ), '[]'::jsonb)
  ) into v_res;

  return v_res;
end;
$$;

revoke all on function painel_financeiro_periodo(text, date, date) from public;
grant execute on function painel_financeiro_periodo(text, date, date) to anon, authenticated;

-- ─────────────────────────────────────────────────────────────
--  2. Limpeza de dados pessoais (30 dias após o atendimento)
-- ─────────────────────────────────────────────────────────────

-- Cada registro recebe um telefone-marcador próprio ('removido-<id>') para não
-- ser agrupado com outros nem coincidir com um telefone de verdade.
create or replace function limpar_dados_antigos()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_qtd  integer;
begin
  update agendamentos
     set cliente_nome  = 'Cliente removida',
         cliente_phone = 'removido-' || id::text
   where data < v_hoje - 30
     and cliente_phone not like 'removido-%';
  get diagnostics v_qtd = row_count;
  return v_qtd;
end;
$$;

revoke all on function limpar_dados_antigos() from public, anon, authenticated;

-- ─────────────────────────────────────────────────────────────
--  3. Agendamento diário (03:00 de Brasília = 06:00 UTC)
-- ─────────────────────────────────────────────────────────────

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- A chamada HTTP pede à Edge Function para apagar da agenda Google os eventos
-- com mais de 30 dias (eles também carregam nome e telefone).
-- ATENÇÃO: troque a URL abaixo pela do seu projeto Supabase ao reutilizar.
select cron.schedule(
  'limpeza-dados-clientes',
  '0 6 * * *',
  $cron$
    select public.limpar_dados_antigos();
    select net.http_post(
      url     := 'https://kbhjqmajmdwfdfoampnw.supabase.co/functions/v1/google-calendar',
      body    := '{"action":"limpar"}'::jsonb,
      headers := '{"Content-Type":"application/json"}'::jsonb
    );
  $cron$
);

-- ─────────────────────────────────────────────────────────────
--  4. Clientes frequentes: ignora registros anonimizados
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
       and a.cliente_phone not like 'removido-%'   -- registros já anonimizados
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
