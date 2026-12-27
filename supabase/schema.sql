-- Run this SQL in your Supabase Project → SQL Editor
-- Creates the server-managed `ecc_incidents` table for CHRONO RESCUE.
-- Row Level Security (RLS) is enabled with NO public anon policies so all reads
-- and writes go exclusively through your backend server using SUPABASE_SERVICE_ROLE_KEY.

create table if not exists public.ecc_incidents (
  id text primary key,
  title text not null,
  description text not null,
  category text not null,
  mode text not null check (mode in ('normal', 'disaster', 'world_cup')),
  severity text not null check (severity in ('critical', 'high', 'medium', 'normal')),
  is_emergency boolean not null default true,
  status text not null check (status in ('active_call', 'transferring', 'queued', 'dispatched', 'resolved')),
  call_status text not null,
  ai_active boolean not null default true,
  location_name text not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  caller_name text not null,
  caller_contact text,
  affected_people integer,
  assigned_operator_id text,
  call_notes text,
  history jsonb not null default '[]'::jsonb,
  is_simulated boolean not null default true
);

create index if not exists idx_ecc_incidents_updated_at
  on public.ecc_incidents (updated_at desc);

create index if not exists idx_ecc_incidents_mode_severity
  on public.ecc_incidents (mode, severity);

alter table public.ecc_incidents enable row level security;

-- Intentionally no anon/authenticated policies:
-- Backend requests authenticated via server-side SUPABASE_SERVICE_ROLE_KEY bypass RLS safely.
