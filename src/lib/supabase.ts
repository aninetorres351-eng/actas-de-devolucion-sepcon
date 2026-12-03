import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const rawUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const rawAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

function isValidHttpUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const SUPABASE_URL = rawUrl?.trim() || '';
export const SUPABASE_ANON_KEY = rawAnonKey?.trim() || '';

export const isSupabaseConfigured =
  isValidHttpUrl(SUPABASE_URL) &&
  SUPABASE_ANON_KEY.length > 10 &&
  !SUPABASE_URL.includes('tu-proyecto.supabase.co') &&
  !SUPABASE_ANON_KEY.includes('tu-anon-key-publica');

export const STORAGE_BUCKET = 'actas-archivos';
export const ACTAS_TABLE = 'actas_devolucion';
export const PERFILES_TABLE = 'perfiles_usuarios';

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * Cliente secundario con persistSession: false para que la administradora pueda
 * registrar nuevos usuarios sin cerrar su propia sesión activa.
 */
export function createSecondaryAuthClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export const SUPABASE_SETUP_SQL = `-- 1. Crear tabla de perfiles y roles de usuario
create table if not exists public.perfiles_usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null default '',
  email text not null unique,
  rol text not null check (rol in ('admin', 'editor', 'lector')),
  created_at timestamptz not null default now()
);

alter table public.perfiles_usuarios enable row level security;

create policy "Usuarios autenticados leen perfiles"
  on public.perfiles_usuarios for select
  to authenticated
  using (true);

create policy "Crear primer admin o admin crea perfiles"
  on public.perfiles_usuarios for insert
  to authenticated
  with check (
    not exists (select 1 from public.perfiles_usuarios where rol = 'admin')
    or exists (select 1 from public.perfiles_usuarios where id = auth.uid() and rol = 'admin')
  );

create policy "Solo admin actualiza roles"
  on public.perfiles_usuarios for update
  to authenticated
  using (
    exists (select 1 from public.perfiles_usuarios where id = auth.uid() and rol = 'admin')
  );

create policy "Solo admin elimina perfiles"
  on public.perfiles_usuarios for delete
  to authenticated
  using (
    exists (select 1 from public.perfiles_usuarios where id = auth.uid() and rol = 'admin')
  );

-- 2. Crear tabla global compartida para Actas de Devolución
create table if not exists public.actas_devolucion (
  id uuid primary key default gen_random_uuid(),
  codigo_formato text not null default 'PMAI-300-OF-X-002- Prot 01 Revision:0',
  fecha_formato text not null default '15/05/2021',
  cliente text not null default 'PLUSPETROL',
  proyecto text not null default '',
  proveedor text not null default '',
  fecha text not null default '',
  documento_devolucion text not null default '1/1',
  numero_registro text not null default '',
  almacen_destino text not null default '',
  cc text not null default '',
  cc_descripcion text not null default '',
  area text not null default '',
  orden_compra text not null default '',
  documento_referencia text not null default '',
  guia_remision text not null default '',
  items jsonb not null default '[]'::jsonb,
  comentarios text not null default '',
  fotos jsonb not null default '[]'::jsonb,
  pdfs jsonb not null default '[]'::jsonb,
  firmas jsonb not null default '{}'::jsonb,
  creado_por_id uuid references auth.users(id),
  creado_por_email text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter publication supabase_realtime add table public.actas_devolucion;

alter table public.actas_devolucion enable row level security;

create policy "Usuarios autenticados leen todas las actas"
  on public.actas_devolucion for select
  to authenticated
  using (true);

create policy "Admin y Editores crean actas"
  on public.actas_devolucion for insert
  to authenticated
  with check (
    exists (
      select 1 from public.perfiles_usuarios
      where id = auth.uid() and rol in ('admin', 'editor')
    )
  );

create policy "Admin y Editores actualizan actas"
  on public.actas_devolucion for update
  to authenticated
  using (
    exists (
      select 1 from public.perfiles_usuarios
      where id = auth.uid() and rol in ('admin', 'editor')
    )
  );

-- 3. Crear bucket de Storage "actas-archivos"
insert into storage.buckets (id, name, public)
values ('actas-archivos', 'actas-archivos', true)
on conflict (id) do nothing;

create policy "Acceso público lectura actas-archivos"
  on storage.objects for select
  using (bucket_id = 'actas-archivos');

create policy "Admin y Editores suben a actas-archivos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'actas-archivos' and
    exists (
      select 1 from public.perfiles_usuarios
      where id = auth.uid() and rol in ('admin', 'editor')
    )
  );

create policy "Admin y Editores eliminan en actas-archivos"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'actas-archivos' and
    exists (
      select 1 from public.perfiles_usuarios
      where id = auth.uid() and rol in ('admin', 'editor')
    )
  );`;
