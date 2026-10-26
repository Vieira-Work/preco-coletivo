-- =============================================================================
-- Preco Coletivo — initial schema
-- Fase 1: estabelecimento, nota, item_nota, observacao_preco
-- =============================================================================

-- ----------------------------------------------------------------------------
-- Tables
-- ----------------------------------------------------------------------------

create table estabelecimento (
  id            uuid        primary key default gen_random_uuid(),
  cnpj          text        unique not null,
  razao_social  text        not null,
  endereco      text,
  municipio     text,
  uf            text        not null,
  created_at    timestamptz default now()
);

create table nota (
  id                  uuid        primary key default gen_random_uuid(),
  chave_acesso        text        unique not null,
  estabelecimento_id  uuid        references estabelecimento,
  data_emissao        timestamptz not null,
  valor_total         numeric     not null,
  status              text        not null default 'ativa',
  created_at          timestamptz default now()
);

create table item_nota (
  id              uuid        primary key default gen_random_uuid(),
  nota_id         uuid        references nota not null,
  descricao       text        not null,
  codigo_interno  text,
  quantidade      numeric,
  unidade         text,
  valor_unitario  numeric     not null,
  valor_total     numeric
);

create table observacao_preco (
  id                    uuid        primary key default gen_random_uuid(),
  item_nota_id          uuid        references item_nota not null,
  estabelecimento_id    uuid        references estabelecimento not null,
  descricao             text        not null,
  valor_unitario        numeric     not null,
  data                  timestamptz not null,
  produto_canonico_id   uuid,               -- reserved for Fase 2 AI normalisation; no FK yet
  created_at            timestamptz default now()
);

-- ----------------------------------------------------------------------------
-- Indexes
-- ----------------------------------------------------------------------------

create index on nota             (chave_acesso);
create index on estabelecimento  (cnpj);
create index on observacao_preco (descricao);

-- ----------------------------------------------------------------------------
-- Row Level Security
-- ----------------------------------------------------------------------------

alter table estabelecimento    enable row level security;
alter table nota               enable row level security;
alter table item_nota          enable row level security;
alter table observacao_preco   enable row level security;

-- Public read on estabelecimento, item_nota, observacao_preco.
-- nota intentionally has NO public SELECT policy: chave_acesso is sensitive;
-- reads happen server-side via the service-role key, which bypasses RLS.

create policy "public read estabelecimento"
  on estabelecimento for select using (true);

create policy "public read item_nota"
  on item_nota for select using (true);

create policy "public read observacao_preco"
  on observacao_preco for select using (true);

-- No insert/update/delete policies anywhere: all writes use the service-role key.
