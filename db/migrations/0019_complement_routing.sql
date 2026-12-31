-- Additive 2026 Wrapped & Bidirectional Complement Routing schema + hot-path indexes.

create index if not exists users_lower_gh_handle_idx
  on users (lower(gh_handle));

create index if not exists uploads_user_uploaded_idx
  on uploads (user_id, uploaded_at desc);

create index if not exists uploads_sig_fp_idx
  on uploads ((raw_meta->>'signatureFingerprint'));

alter table profile_settings
  drop constraint if exists profile_settings_looking_for_check;

alter table profile_settings
  add constraint profile_settings_looking_for_check
  check (
    looking_for in (
      'pair-coding',
      'pair-jam',
      'co-founder',
      'core-team',
      'sprint-contractor',
      'hire',
      'mentor',
      'mentee',
      'idle'
    )
  );

alter table profile_settings
  add column if not exists availability_modes text[] not null default '{}',
  add column if not exists subject_type text not null default 'human'
    check (subject_type in ('human', 'agent'));

create index if not exists profile_settings_availability_modes_gin_idx
  on profile_settings using gin (availability_modes);

create table if not exists complement_briefs (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references users(id) on delete cascade,
  engagement_mode text not null
    check (engagement_mode in ('co-founder', 'core-team', 'sprint-contractor', 'pair-jam', 'mentor', 'mentee')),
  seeker_archetype text not null
    check (seeker_archetype in ('orchestrator', 'shipper', 'architect', 'debugger', 'polyglot', 'sprinter', 'deepdiver', 'builder')),
  target_archetypes text[] not null default '{}',
  gap_facets text[] not null default '{}',
  needed_craft_domains text[] not null default '{}',
  chronotype_pref text not null default 'flexible',
  summary text not null check (length(summary) <= 280),
  trial_build_prompt text not null check (length(trial_build_prompt) <= 320),
  feature_vector real[],
  contact_url text check (contact_url is null or length(contact_url) <= 500),
  attestation jsonb,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists complement_briefs_mode_expires_idx
  on complement_briefs (engagement_mode, expires_at desc);

create index if not exists complement_briefs_owner_expires_idx
  on complement_briefs (owner_user_id, expires_at desc);

create index if not exists complement_briefs_needed_crafts_gin_idx
  on complement_briefs using gin (needed_craft_domains);

create index if not exists complement_briefs_target_archetypes_gin_idx
  on complement_briefs using gin (target_archetypes);

alter table match_intro_events
  drop constraint if exists match_intro_events_goal_check;

alter table match_intro_events
  add constraint match_intro_events_goal_check
  check (
    goal in (
      'pair-coding',
      'pair-jam',
      'co-founder',
      'core-team',
      'sprint-contractor',
      'hire',
      'mentor',
      'mentee'
    )
  );
