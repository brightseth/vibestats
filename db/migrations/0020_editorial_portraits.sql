-- Vibestats v2: 1-of-1 Editorial Builder Portraits & Semantic Obsession Matching.
-- Additive migration — preserves all v1 tables cleanly.

create table if not exists editorial_portraits (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null check (slug ~ '^[A-Za-z0-9_-]{4,48}$'),
  user_id uuid references users(id) on delete set null,
  gh_handle text check (gh_handle is null or gh_handle ~ '^[A-Za-z0-9-]{1,39}$'),
  issue_number serial not null,
  headline text not null check (length(headline) between 3 and 120),
  subhead text not null default '' check (length(subhead) <= 260),
  stats_line text not null default '' check (length(stats_line) <= 140),
  chapters jsonb not null default '[]'::jsonb,
  wins jsonb not null default '[]'::jsonb,
  fun_moment text not null default '' check (length(fun_moment) <= 400),
  blind_spot text not null default '' check (length(blind_spot) <= 280),
  obsessed_with text not null default '' check (length(obsessed_with) <= 240),
  looking_for_note text not null default '' check (length(looking_for_note) <= 280),
  ink_accent text not null default 'vermilion'
    check (ink_accent in ('vermilion', 'cobalt', 'forest', 'ochre', 'plum')),
  contact_url text check (contact_url is null or length(contact_url) <= 420),
  open_to_connect boolean not null default true,
  privacy text not null default 'public'
    check (privacy in ('public', 'unlisted', 'private')),
  search_tokens text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists editorial_portraits_handle_idx
  on editorial_portraits (lower(gh_handle), updated_at desc)
  where gh_handle is not null;

create index if not exists editorial_portraits_public_idx
  on editorial_portraits (privacy, updated_at desc)
  where privacy = 'public';

create index if not exists editorial_portraits_tokens_gin_idx
  on editorial_portraits using gin (search_tokens);
