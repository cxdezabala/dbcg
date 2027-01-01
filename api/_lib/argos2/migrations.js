// Migraciones de Argos 2.0. Cada una tiene `up` y `down`; se aplican en orden y
// en una transacción (ver db.js). No se edita una migración ya aplicada: se añade otra.
//
// Aislamiento: toda tabla comercial lleva pipeline_id y las claves foráneas son
// compuestas (pipeline_id, x_id), así la base rechaza cruces entre pipelines
// aunque el código tenga un error.
const T = `created_at timestamptz not null default now()`;
const P = `pipeline_id uuid not null references pipelines(id) on delete cascade`;
const ID = `id uuid primary key default gen_random_uuid()`;

module.exports = [{
  id: '001_inicial',
  up: `
create table pipelines (
  ${ID}, name text not null check (length(name) between 1 and 120), description text not null default '',
  color text not null default '#16847c' check (color ~ '^#[0-9a-fA-F]{6}$'),
  status text not null default 'borrador' check (status in ('borrador','activo','pausado','archivado')),
  stages jsonb not null, ${T}, updated_at timestamptz not null default now());
create unique index pipelines_name on pipelines (lower(name)) where status <> 'archivado';

create table pipeline_missions (
  pipeline_id uuid primary key references pipelines(id) on delete cascade,
  brief jsonb not null default '{}', rev int not null default 1, active_version_id uuid, updated_at timestamptz not null default now());
create table pipeline_mission_versions (
  ${ID}, ${P}, version int not null, mission jsonb not null, brief jsonb not null,
  origin text not null check (origin in ('ia','reglas','usuario','importada')), prompt_version text, model text,
  created_by text not null, approved_by text, approved_at timestamptz, ${T},
  unique (pipeline_id, version), unique (pipeline_id, id));
alter table pipeline_missions add foreign key (pipeline_id, active_version_id) references pipeline_mission_versions (pipeline_id, id);

create table research_runs (
  ${ID}, ${P}, mission_version_id uuid, trigger text not null check (trigger in ('manual','programada')),
  status text not null default 'en_curso' check (status in ('en_curso','completada','parcial','fallida','cancelada')),
  idempotency_key text not null, summary jsonb not null default '{}', error text, started_at timestamptz not null default now(), finished_at timestamptz,
  unique (pipeline_id, id), unique (pipeline_id, idempotency_key),
  foreign key (pipeline_id, mission_version_id) references pipeline_mission_versions (pipeline_id, id));

create table migration_batches (
  ${ID}, ${P}, source text not null, status text not null default 'en_curso' check (status in ('en_curso','completada','revertida')),
  stats jsonb not null default '{}', created_by text not null, ${T}, finished_at timestamptz, unique (pipeline_id, id));

create table accounts (
  ${ID}, ${P}, name text not null, name_key text not null, domain text, tax_id text, website text, country text, location text, sector text,
  employees int, revenue_eur numeric, founded_year int, origin text not null default 'discovery', legacy_id text, legacy jsonb,
  batch_id uuid, dismissed boolean not null default false, ${T}, updated_at timestamptz not null default now(),
  unique (pipeline_id, id), foreign key (pipeline_id, batch_id) references migration_batches (pipeline_id, id));
create unique index accounts_domain on accounts (pipeline_id, domain) where domain is not null;
create unique index accounts_tax on accounts (pipeline_id, tax_id) where tax_id is not null;
create unique index accounts_legacy on accounts (pipeline_id, legacy_id) where legacy_id is not null;
create index accounts_name on accounts (pipeline_id, name_key);

create table account_research (
  ${ID}, ${P}, account_id uuid not null, run_id uuid, origin text not null, payload jsonb not null, researched_at timestamptz not null, ${T},
  foreign key (pipeline_id, account_id) references accounts (pipeline_id, id) on delete cascade,
  foreign key (pipeline_id, run_id) references research_runs (pipeline_id, id));
create index account_research_last on account_research (pipeline_id, account_id, researched_at desc);

create table opportunities (
  ${ID}, ${P}, account_id uuid not null, title text not null default '', stage text not null default 'descubierta',
  priority text not null default 'sin_analizar' check (priority in ('prioritaria','interesante','baja','no_elegible','sin_analizar')),
  score int check (score between 0 and 100), confidence int check (confidence between 0 and 100), eligibility text,
  need_hypothesis text, why_now text, proposed_solution text, open_questions jsonb not null default '[]',
  estimated_value_eur numeric check (estimated_value_eur >= 0), next_follow_up date, last_interaction_at timestamptz,
  close_reason text, researched_at timestamptz, origin text not null default 'motor', rev int not null default 1, ${T}, updated_at timestamptz not null default now(),
  unique (pipeline_id, id), foreign key (pipeline_id, account_id) references accounts (pipeline_id, id) on delete cascade);
create index opportunities_board on opportunities (pipeline_id, stage, score desc nulls last);
create index opportunities_follow on opportunities (next_follow_up) where next_follow_up is not null;
create unique index opportunities_open on opportunities (pipeline_id, account_id) where stage not in ('ganada','perdida','descartada');

create table research_jobs (
  ${ID}, ${P}, run_id uuid not null, account_id uuid, kind text not null check (kind in ('discovery','research','stakeholders','monitoring')),
  status text not null default 'pendiente' check (status in ('pendiente','lanzado','recogido','hecho','reintento','fallido','cancelado')),
  idempotency_key text not null, provider_ref text, input jsonb not null default '{}', result jsonb, error text,
  attempts int not null default 0, run_after timestamptz not null default now(), locked_until timestamptz, ${T}, finished_at timestamptz,
  unique (pipeline_id, idempotency_key), foreign key (pipeline_id, run_id) references research_runs (pipeline_id, id) on delete cascade,
  foreign key (pipeline_id, account_id) references accounts (pipeline_id, id) on delete cascade);
create index research_jobs_queue on research_jobs (status, run_after);

create table evidence_sources (
  ${ID}, ${P}, account_id uuid not null, claim text not null, kind text not null check (kind in ('verificado','estimacion','hipotesis')),
  dimension text, url text check (url is null or url ~* '^https?://'), title text, trace text not null default 'no_contrastada' check (trace in ('consultada','dominio','no_contrastada','heredada')),
  published_on text, checked_at timestamptz not null default now(), unique (pipeline_id, id),
  check (kind <> 'verificado' or trace = 'consultada'),
  foreign key (pipeline_id, account_id) references accounts (pipeline_id, id) on delete cascade);
create index evidence_account on evidence_sources (pipeline_id, account_id);

create table opportunity_scores (
  ${ID}, ${P}, opportunity_id uuid not null, mission_version_id uuid, score int, confidence int, coverage int, items jsonb not null, ${T},
  foreign key (pipeline_id, opportunity_id) references opportunities (pipeline_id, id) on delete cascade,
  foreign key (pipeline_id, mission_version_id) references pipeline_mission_versions (pipeline_id, id));
create index opportunity_scores_last on opportunity_scores (pipeline_id, opportunity_id, created_at desc);

create table opportunity_signals (
  ${ID}, ${P}, opportunity_id uuid not null, evidence_id uuid, kind text not null, title text not null, detail text, occurred_on text,
  relevant boolean not null default true, seen boolean not null default false, origin text not null, detected_at timestamptz not null default now(),
  foreign key (pipeline_id, opportunity_id) references opportunities (pipeline_id, id) on delete cascade,
  foreign key (pipeline_id, evidence_id) references evidence_sources (pipeline_id, id));

create table stakeholders (
  ${ID}, ${P}, account_id uuid not null, name text not null, title text, role text check (role is null or role in ('comprador_economico','decisor_funcional','sponsor','influenciador','validador_tecnico','gatekeeper')),
  profile_url text check (profile_url is null or profile_url ~* '^https?://'), email text, phone text, language text,
  verified boolean not null default false, verified_at timestamptz, confidence text not null default 'baja' check (confidence in ('alta','media','baja')), origin text not null default 'motor',
  ${T}, updated_at timestamptz not null default now(), unique (pipeline_id, id), check (not verified or verified_at is not null),
  foreign key (pipeline_id, account_id) references accounts (pipeline_id, id) on delete cascade);
create unique index stakeholders_person on stakeholders (pipeline_id, account_id, lower(name));
create table stakeholder_sources (
  ${ID}, ${P}, stakeholder_id uuid not null, description text, url text check (url is null or url ~* '^https?://'), trace text not null default 'no_contrastada', checked_at timestamptz not null default now(),
  foreign key (pipeline_id, stakeholder_id) references stakeholders (pipeline_id, id) on delete cascade);

create table relationship_interactions (
  ${ID}, ${P}, opportunity_id uuid not null, stakeholder_id uuid, kind text not null, direction text check (direction in ('saliente','entrante')), body text not null default '', occurred_at timestamptz not null default now(), created_by text not null, ${T},
  foreign key (pipeline_id, opportunity_id) references opportunities (pipeline_id, id) on delete cascade,
  foreign key (pipeline_id, stakeholder_id) references stakeholders (pipeline_id, id));
create index interactions_opp on relationship_interactions (pipeline_id, opportunity_id, occurred_at desc);
create table commercial_tasks (
  ${ID}, ${P}, opportunity_id uuid, title text not null, due_on date, done_at timestamptz, origin text not null default 'usuario', ${T},
  foreign key (pipeline_id, opportunity_id) references opportunities (pipeline_id, id) on delete cascade);
create index tasks_due on commercial_tasks (due_on) where done_at is null;
create table message_drafts (
  ${ID}, ${P}, opportunity_id uuid not null, stakeholder_id uuid not null, kind text not null, language text, body text not null, warnings jsonb not null default '[]', prompt_version text,
  status text not null default 'borrador' check (status in ('borrador','copiado','enviado_manual','descartado')), sent_at timestamptz, ${T}, updated_at timestamptz not null default now(),
  foreign key (pipeline_id, opportunity_id) references opportunities (pipeline_id, id) on delete cascade,
  foreign key (pipeline_id, stakeholder_id) references stakeholders (pipeline_id, id) on delete cascade);
create table feedback (
  ${ID}, ${P}, opportunity_id uuid not null, rating text not null check (rating in ('excelente','interesante','investigar_mas','no_encaja','no_es_momento','info_incorrecta')), comment text not null default '', created_by text not null, ${T},
  foreign key (pipeline_id, opportunity_id) references opportunities (pipeline_id, id) on delete cascade);
create table learning_recommendations (
  ${ID}, ${P}, area text not null, proposal jsonb not null, rationale text not null, sample_size int not null,
  status text not null default 'propuesta' check (status in ('propuesta','aprobada','rechazada')), decided_by text, decided_at timestamptz, ${T});

-- Bajas de contacto: comunes a todos los pipelines (decisión 6). No guardan de
-- qué pipeline vienen, para no filtrar información comercial entre ellos.
create table contact_exclusions (
  ${ID}, kind text not null check (kind in ('email','perfil','dominio')), value_key text not null, reason text not null default '', ${T}, unique (kind, value_key));

create table usage_metrics (
  ${P}, month date not null, kind text not null, calls int not null default 0, searches int not null default 0, input_tokens bigint not null default 0, output_tokens bigint not null default 0,
  primary key (pipeline_id, month, kind));

-- Registro de solo inserción: sin clave foránea para que sobreviva al borrado.
create table audit_logs (
  id bigint generated always as identity primary key, pipeline_id uuid, actor text not null, action text not null, summary text not null check (summary <> '' and summary not like '%undefined%'),
  entity_id uuid, detail jsonb not null default '{}', at timestamptz not null default now());
create index audit_recent on audit_logs (pipeline_id, at desc);
create function argos2_inmutable() returns trigger language plpgsql as $$ begin raise exception 'Registro inmutable: %', tg_table_name; end $$;
create trigger audit_inmutable before update or delete on audit_logs for each row execute function argos2_inmutable();
create trigger version_inmutable before update of mission, brief, version, pipeline_id on pipeline_mission_versions for each row execute function argos2_inmutable();
`,
  down: `
drop table if exists audit_logs, usage_metrics, contact_exclusions, learning_recommendations, feedback, message_drafts, commercial_tasks, relationship_interactions,
  stakeholder_sources, stakeholders, opportunity_signals, opportunity_scores, evidence_sources, research_jobs, opportunities, account_research, accounts, migration_batches, research_runs cascade;
drop table if exists pipeline_missions, pipeline_mission_versions, pipelines cascade;
drop function if exists argos2_inmutable();
`
}, {
  id: '002_motor',
  up: `
-- Una sola investigación en curso por pipeline: evita dobles clics y gastos duplicados.
create unique index research_runs_one on research_runs (pipeline_id) where status = 'en_curso';
alter table research_jobs add column launched_at timestamptz, add column searches int not null default 0, add column tokens bigint not null default 0;
create index research_jobs_run on research_jobs (run_id);
-- Al reinvestigar, las pruebas anteriores se conservan pero dejan de contar.
alter table evidence_sources add column current boolean not null default true;
alter table opportunities add column discovery jsonb;
`,
  down: `
alter table opportunities drop column discovery;
alter table evidence_sources drop column current;
drop index research_jobs_run;
alter table research_jobs drop column launched_at, drop column searches, drop column tokens;
drop index research_runs_one;
`
}, {
  id: '003_relaciones',
  up: `
-- Baja de una persona aunque no conste su email ni su perfil.
alter table stakeholders add column do_not_contact boolean not null default false;
alter table message_drafts add column instructions text not null default '';
create index drafts_opp on message_drafts (pipeline_id, opportunity_id, updated_at desc);
create index tasks_open on commercial_tasks (pipeline_id, due_on) where done_at is null;
`,
  down: `
drop index tasks_open;
drop index drafts_opp;
alter table message_drafts drop column instructions;
alter table stakeholders drop column do_not_contact;
`
}];
