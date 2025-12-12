-- Construction Management System - Advanced Features
-- Migração inicial (tabelas + storage bucket + campos avançados)

-- Extensões
create extension if not exists pgcrypto;

-- Obras (construções)
create table if not exists public.obras (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  nome text not null,
  cliente text,
  status text,

  -- Contrato
  valor_total_contrato numeric,
  saldo_contrato numeric
);

-- Medições do contrato
create table if not exists public.obra_medicoes (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  obra_id uuid not null references public.obras(id) on delete cascade,
  data date not null,
  valor numeric not null default 0,
  descricao text
);
create index if not exists obra_medicoes_obra_id_idx on public.obra_medicoes(obra_id);
create index if not exists obra_medicoes_data_idx on public.obra_medicoes(data);

-- Documentos (metadados + vínculo com Storage)
create table if not exists public.documentos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  obra_id uuid references public.obras(id) on delete set null,

  tipo text not null check (tipo in ('nota_fiscal','recibo','contrato','outro')),
  nome_arquivo text not null,
  mime_type text not null,
  tamanho_bytes bigint not null,

  storage_bucket text not null,
  storage_path text not null,

  -- Metadados enriquecidos (OCR)
  data_documento date,
  fornecedor_cliente text,
  valor numeric,
  descricao text,

  ocr_status text check (ocr_status in ('pendente','processando','concluido','erro')) default 'pendente',
  ocr_erro text
);
create index if not exists documentos_obra_id_idx on public.documentos(obra_id);
create index if not exists documentos_data_documento_idx on public.documentos(data_documento);

-- Notas fiscais (invoices)
create table if not exists public.notas_fiscais (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  obra_id uuid references public.obras(id) on delete set null,
  documento_id uuid references public.documentos(id) on delete set null,

  numero text,
  fornecedor text,
  descricao text,

  data_emissao date,
  data_vencimento date,
  status text,

  valor numeric,
  reembolsavel boolean not null default false,
  valor_reembolso numeric
);
create index if not exists notas_fiscais_obra_id_idx on public.notas_fiscais(obra_id);
create index if not exists notas_fiscais_reembolsavel_idx on public.notas_fiscais(reembolsavel);

-- Pagamentos
create table if not exists public.pagamentos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  obra_id uuid references public.obras(id) on delete set null,
  documento_id uuid references public.documentos(id) on delete set null,

  data date not null,
  valor numeric not null default 0,
  descricao text,

  reembolsavel boolean not null default false
);
create index if not exists pagamentos_obra_id_idx on public.pagamentos(obra_id);
create index if not exists pagamentos_reembolsavel_idx on public.pagamentos(reembolsavel);

-- Impostos e guias (para export e relatórios)
create table if not exists public.impostos (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),

  obra_id uuid references public.obras(id) on delete set null,
  documento_id uuid references public.documentos(id) on delete set null,

  tipo text not null,
  competencia text,
  data_vencimento date,
  valor numeric,
  status text,
  data_pagamento date
);
create index if not exists impostos_obra_id_idx on public.impostos(obra_id);
create index if not exists impostos_vencimento_idx on public.impostos(data_vencimento);

-- Storage bucket (executar no painel/CLI do Supabase)
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do nothing;

-- RLS
alter table public.obras enable row level security;
alter table public.obra_medicoes enable row level security;
alter table public.documentos enable row level security;
alter table public.notas_fiscais enable row level security;
alter table public.pagamentos enable row level security;
alter table public.impostos enable row level security;

-- Políticas simples (ajuste para multi-tenant se necessário)
-- OBS: para desenvolvimento rápido, liberamos para authenticated.

do $$ begin
  if not exists (select 1 from pg_policies where schemaname='public' and tablename='obras' and policyname='obras_authenticated_all') then
    create policy obras_authenticated_all on public.obras for all to authenticated using (true) with check (true);
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='obra_medicoes' and policyname='obra_medicoes_authenticated_all') then
    create policy obra_medicoes_authenticated_all on public.obra_medicoes for all to authenticated using (true) with check (true);
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='documentos' and policyname='documentos_authenticated_all') then
    create policy documentos_authenticated_all on public.documentos for all to authenticated using (true) with check (true);
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='notas_fiscais' and policyname='notas_fiscais_authenticated_all') then
    create policy notas_fiscais_authenticated_all on public.notas_fiscais for all to authenticated using (true) with check (true);
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='pagamentos' and policyname='pagamentos_authenticated_all') then
    create policy pagamentos_authenticated_all on public.pagamentos for all to authenticated using (true) with check (true);
  end if;

  if not exists (select 1 from pg_policies where schemaname='public' and tablename='impostos' and policyname='impostos_authenticated_all') then
    create policy impostos_authenticated_all on public.impostos for all to authenticated using (true) with check (true);
  end if;
end $$;

-- Storage policies (ajuste conforme necessidade)
-- Permite usuários autenticados ler/gravar no bucket documents.

do $$ begin
  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='documents_read_authenticated') then
    create policy documents_read_authenticated on storage.objects
      for select to authenticated
      using (bucket_id = 'documents');
  end if;

  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='documents_write_authenticated') then
    create policy documents_write_authenticated on storage.objects
      for insert to authenticated
      with check (bucket_id = 'documents');
  end if;

  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='documents_update_authenticated') then
    create policy documents_update_authenticated on storage.objects
      for update to authenticated
      using (bucket_id = 'documents')
      with check (bucket_id = 'documents');
  end if;

  if not exists (select 1 from pg_policies where schemaname='storage' and tablename='objects' and policyname='documents_delete_authenticated') then
    create policy documents_delete_authenticated on storage.objects
      for delete to authenticated
      using (bucket_id = 'documents');
  end if;
end $$;
