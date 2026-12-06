// Cria as tabelas do banco (se ainda nao existirem). Roda antes do site e do motor.
import pg from "pg";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[init-db] DATABASE_URL nao definida");
  process.exit(1);
}

// Novos valores de enum precisam ser adicionados (e "confirmados") em uma
// transação separada da que os usa (ex.: como DEFAULT de coluna), senão o
// Postgres recusa com "unsafe use of new value of enum type".
const enumSql = `
DO $$ BEGIN CREATE TYPE flow_block_type AS ENUM ('START','TEXT_MESSAGE','IMAGE','VIDEO','AUDIO','DOCUMENT','LIST','RESPONSE_WAIT','CONDITION','END'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE flow_trigger_type AS ENUM ('FIRST_MESSAGE','KEYWORD','SCHEDULED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE conversation_state_status AS ENUM ('ACTIVE','PAUSED','COMPLETED','FAILED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE whatsapp_status AS ENUM ('DISCONNECTED','QR_PENDING','CONNECTED'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE message_direction AS ENUM ('IN','OUT'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE lead_stage AS ENUM ('PROSPECT','QUALIFIED','NEGOTIATING','CLOSED_WON','CLOSED_LOST'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN CREATE TYPE sale_type AS ENUM ('ANY','WHOLESALE','RETAIL'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TYPE lead_stage ADD VALUE IF NOT EXISTS 'FIRST_CONTACT';
ALTER TYPE lead_stage ADD VALUE IF NOT EXISTS 'SECOND_CONTACT';
ALTER TYPE lead_stage ADD VALUE IF NOT EXISTS 'HOT_LEAD';
ALTER TYPE lead_stage ADD VALUE IF NOT EXISTS 'SALE';
`;

const sql = `

CREATE TABLE IF NOT EXISTS flows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(255) NOT NULL,
  description text,
  enabled boolean NOT NULL DEFAULT true,
  phone_number varchar(40) NOT NULL,
  priority integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS flows_phone_number_idx ON flows (phone_number);
CREATE INDEX IF NOT EXISTS flows_priority_idx ON flows (priority);

CREATE TABLE IF NOT EXISTS flow_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flow_id uuid NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
  type flow_block_type NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  position_x integer NOT NULL DEFAULT 0,
  position_y integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS flow_blocks_flow_id_idx ON flow_blocks (flow_id);

CREATE TABLE IF NOT EXISTS flow_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flow_id uuid NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
  from_block_id uuid NOT NULL REFERENCES flow_blocks(id) ON DELETE CASCADE,
  to_block_id uuid NOT NULL REFERENCES flow_blocks(id) ON DELETE CASCADE,
  label varchar(100),
  condition_key varchar(100),
  condition_value varchar(255),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS flow_connections_flow_id_idx ON flow_connections (flow_id);

CREATE TABLE IF NOT EXISTS flow_triggers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  flow_id uuid NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
  type flow_trigger_type NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS flow_triggers_flow_id_idx ON flow_triggers (flow_id);

CREATE TABLE IF NOT EXISTS whatsapp_sessions (
  id varchar(40) PRIMARY KEY DEFAULT 'default',
  status whatsapp_status NOT NULL DEFAULT 'DISCONNECTED',
  qr_code_data_url text,
  connected_phone varchar(40),
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_jid varchar(60) NOT NULL,
  lead_name varchar(200),
  profile_pic_url text,
  last_message_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- (índice antigo por telefone removido: o mesmo cliente pode falar com contas diferentes)

CREATE TABLE IF NOT EXISTS messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  direction message_direction NOT NULL,
  body text NOT NULL,
  message_type varchar(40),
  whatsapp_message_id varchar(255),
  sent_at timestamptz NOT NULL DEFAULT now(),
  media_data_url text,
  media_mime_type varchar(100),
  media_file_name varchar(255)
);
CREATE INDEX IF NOT EXISTS messages_conversation_id_idx ON messages (conversation_id);
CREATE INDEX IF NOT EXISTS messages_sent_at_idx ON messages (sent_at);

CREATE TABLE IF NOT EXISTS sellers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(150) NOT NULL,
  phone varchar(40),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  card_name varchar(200),
  stage lead_stage NOT NULL DEFAULT 'FIRST_CONTACT',
  city varchar(120),
  email varchar(200),
  phone varchar(40),
  seller_id uuid REFERENCES sellers(id) ON DELETE SET NULL,
  deal_value double precision,
  closed boolean NOT NULL DEFAULT false,
  closed_at timestamptz,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS seller_id uuid REFERENCES sellers(id) ON DELETE SET NULL;
ALTER TABLE leads ALTER COLUMN stage SET DEFAULT 'FIRST_CONTACT';
CREATE UNIQUE INDEX IF NOT EXISTS leads_conversation_id_idx ON leads (conversation_id);
CREATE INDEX IF NOT EXISTS leads_stage_idx ON leads (stage);
CREATE INDEX IF NOT EXISTS leads_closed_idx ON leads (closed);
CREATE INDEX IF NOT EXISTS leads_seller_id_idx ON leads (seller_id);

CREATE TABLE IF NOT EXISTS tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(60) NOT NULL,
  color varchar(20) NOT NULL DEFAULT 'blue',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lead_tags (
  lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES tags(id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS lead_tags_lead_id_tag_id_idx ON lead_tags (lead_id, tag_id);
CREATE INDEX IF NOT EXISTS lead_tags_tag_id_idx ON lead_tags (tag_id);

CREATE TABLE IF NOT EXISTS distribution_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region varchar(120),
  sale_type sale_type NOT NULL DEFAULT 'ANY',
  seller_id uuid NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
  priority integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS distribution_rules_priority_idx ON distribution_rules (priority);

CREATE TABLE IF NOT EXISTS quick_replies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shortcut varchar(60) NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_settings (
  id varchar(20) PRIMARY KEY DEFAULT 'default',
  system_prompt text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- A linha "default" é criada pela API (GET /api/sdr/settings) na primeira
-- vez, já com o texto padrão da IA de triagem — não semeamos aqui pra não
-- gravar um prompt vazio antes disso.

ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT false;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS model varchar(80) NOT NULL DEFAULT 'claude-sonnet-4-5';
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS handoff_message text;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS notify_seller boolean NOT NULL DEFAULT true;

ALTER TABLE messages ADD COLUMN IF NOT EXISTS sender varchar(20);

ALTER TABLE leads ADD COLUMN IF NOT EXISTS ai_paused boolean NOT NULL DEFAULT false;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ad_source jsonb;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ai_summary text;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS score integer;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS interest varchar(255);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS sale_type sale_type NOT NULL DEFAULT 'ANY';

CREATE TABLE IF NOT EXISTS partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(200) NOT NULL,
  responsible varchar(150),
  email varchar(200),
  phone varchar(40),
  city varchar(120),
  document varchar(30),
  commission double precision,
  active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(150) NOT NULL,
  email varchar(200) NOT NULL,
  password_hash text NOT NULL,
  role varchar(20) NOT NULL DEFAULT 'SELLER',
  permissions jsonb NOT NULL DEFAULT '[]'::jsonb,
  seller_id uuid REFERENCES sellers(id) ON DELETE SET NULL,
  partner_id uuid REFERENCES partners(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS app_users_email_idx ON app_users (email);

CREATE TABLE IF NOT EXISTS platform_settings (
  id varchar(20) PRIMARY KEY DEFAULT 'default',
  display_name varchar(120) NOT NULL DEFAULT 'SDR WhatsApp',
  subtitle varchar(120),
  logo text,
  menu_bg varchar(20) NOT NULL DEFAULT '#155e75',
  menu_text varchar(20) NOT NULL DEFAULT '#ffffff',
  menu_active varchar(20) NOT NULL DEFAULT '#ffffff',
  top_bg varchar(20) NOT NULL DEFAULT '#ffffff',
  top_text varchar(20) NOT NULL DEFAULT '#0f172a',
  accent varchar(20) NOT NULL DEFAULT '#155e75',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS conversation_states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  flow_id uuid NOT NULL REFERENCES flows(id) ON DELETE CASCADE,
  current_block_id uuid REFERENCES flow_blocks(id) ON DELETE SET NULL,
  variables jsonb NOT NULL DEFAULT '{}'::jsonb,
  status conversation_state_status NOT NULL DEFAULT 'ACTIVE',
  started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS conversation_states_conversation_id_idx ON conversation_states (conversation_id);
CREATE INDEX IF NOT EXISTS conversation_states_flow_id_idx ON conversation_states (flow_id);

CREATE TABLE IF NOT EXISTS flow_executions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  state_id uuid NOT NULL REFERENCES conversation_states(id) ON DELETE CASCADE,
  block_id uuid NOT NULL REFERENCES flow_blocks(id) ON DELETE CASCADE,
  executed_at timestamptz NOT NULL DEFAULT now(),
  result jsonb NOT NULL DEFAULT '{"messageId": null, "error": null}'::jsonb
);
CREATE INDEX IF NOT EXISTS flow_executions_state_id_idx ON flow_executions (state_id);
CREATE INDEX IF NOT EXISTS flow_executions_executed_at_idx ON flow_executions (executed_at);

-- =====================================================================
-- MULTIEMPRESA: Master -> Parceiro -> Cliente
-- =====================================================================
CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid REFERENCES accounts(id) ON DELETE CASCADE,
  type varchar(10) NOT NULL,
  name varchar(200) NOT NULL,
  slug varchar(80) NOT NULL,
  responsible varchar(150),
  email varchar(200),
  phone varchar(40),
  city varchar(120),
  document varchar(30),
  commission double precision,
  notes text,
  modules jsonb NOT NULL DEFAULT '[]'::jsonb,
  ai_source varchar(10) NOT NULL DEFAULT 'PARENT',
  ai_api_key_enc text,
  wa_enabled boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS accounts_slug_idx ON accounts (slug);
CREATE INDEX IF NOT EXISTS accounts_parent_id_idx ON accounts (parent_id);

-- Conta Master (dona da plataforma): criada uma vez, recebe todos os dados que já existiam
INSERT INTO accounts (type, name, slug, modules, ai_source, wa_enabled)
SELECT 'MASTER',
       COALESCE((SELECT subtitle FROM platform_settings WHERE id = 'default' AND subtitle IS NOT NULL LIMIT 1), 'Resplen Motors'),
       'master', '[]'::jsonb, 'OWN', true
WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE type = 'MASTER');

-- Parceiros cadastrados na versão anterior viram contas de parceiro (mesmo id)
INSERT INTO accounts (id, parent_id, type, name, slug, responsible, email, phone, city, document, commission, notes, modules, ai_source, active, created_at)
SELECT p.id, (SELECT id FROM accounts WHERE type = 'MASTER' LIMIT 1), 'PARTNER', p.name,
       'p-' || substr(replace(p.id::text, '-', ''), 1, 10),
       p.responsible, p.email, p.phone, p.city, p.document, p.commission, p.notes,
       '["visao-geral","whatsapp","leads","agenda","configuracoes","parceiros","permissoes","plataforma"]'::jsonb,
       'PARENT', p.active, p.created_at
FROM partners p
WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.id = p.id);

CREATE TABLE IF NOT EXISTS wa_auth (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  key varchar(255) NOT NULL,
  value text NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS wa_auth_account_key_idx ON wa_auth (account_id, key);

-- account_id em todas as tabelas de dados
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE tags ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE distribution_rules ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES accounts(id) ON DELETE CASCADE;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS account_id uuid REFERENCES accounts(id) ON DELETE CASCADE;

-- Usuários antigos do tipo "Parceiro" passam a administrar a conta do parceiro
UPDATE app_users SET account_id = partner_id, role = 'ADMIN',
       permissions = '["visao-geral","whatsapp","leads","agenda","configuracoes","parceiros","permissoes","plataforma"]'::jsonb
WHERE account_id IS NULL AND role = 'PARTNER' AND partner_id IN (SELECT id FROM accounts);

UPDATE conversations SET account_id = (SELECT id FROM accounts WHERE type = 'MASTER' LIMIT 1) WHERE account_id IS NULL;
UPDATE leads l SET account_id = c.account_id FROM conversations c WHERE l.account_id IS NULL AND c.id = l.conversation_id;
UPDATE sellers SET account_id = (SELECT id FROM accounts WHERE type = 'MASTER' LIMIT 1) WHERE account_id IS NULL;
UPDATE tags SET account_id = (SELECT id FROM accounts WHERE type = 'MASTER' LIMIT 1) WHERE account_id IS NULL;
UPDATE quick_replies SET account_id = (SELECT id FROM accounts WHERE type = 'MASTER' LIMIT 1) WHERE account_id IS NULL;
UPDATE distribution_rules SET account_id = (SELECT id FROM accounts WHERE type = 'MASTER' LIMIT 1) WHERE account_id IS NULL;
UPDATE app_users SET account_id = (SELECT id FROM accounts WHERE type = 'MASTER' LIMIT 1) WHERE account_id IS NULL;
UPDATE app_users SET role = 'ADMIN' WHERE role = 'PARTNER';

-- Mesmo número pode conversar com empresas diferentes
DROP INDEX IF EXISTS conversations_phone_jid_idx;
CREATE UNIQUE INDEX IF NOT EXISTS conversations_account_phone_idx ON conversations (account_id, phone_jid);
CREATE INDEX IF NOT EXISTS leads_account_id_idx ON leads (account_id);
CREATE INDEX IF NOT EXISTS sellers_account_id_idx ON sellers (account_id);

-- Configurações de IA e visual passam a ser por conta (id = id da conta)
ALTER TABLE ai_settings ALTER COLUMN id TYPE varchar(64);
ALTER TABLE ai_settings ALTER COLUMN id DROP DEFAULT;
UPDATE ai_settings SET id = (SELECT id::text FROM accounts WHERE type = 'MASTER' LIMIT 1) WHERE id = 'default';
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS scheduling_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS business_hours text;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS reminder_message text;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS reminder_minutes_before integer NOT NULL DEFAULT 0;

ALTER TABLE platform_settings ALTER COLUMN id TYPE varchar(64);
ALTER TABLE platform_settings ALTER COLUMN id DROP DEFAULT;
UPDATE platform_settings SET id = (SELECT id::text FROM accounts WHERE type = 'MASTER' LIMIT 1) WHERE id = 'default';

-- Agenda
CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES leads(id) ON DELETE SET NULL,
  seller_id uuid REFERENCES sellers(id) ON DELETE SET NULL,
  title varchar(200) NOT NULL,
  notes text,
  starts_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 30,
  status varchar(12) NOT NULL DEFAULT 'SCHEDULED',
  reminder_enabled boolean NOT NULL DEFAULT true,
  reminder_message text,
  reminder_minutes_before integer NOT NULL DEFAULT 0,
  reminder_sent_at timestamptz,
  reminder_error text,
  created_by varchar(10) NOT NULL DEFAULT 'HUMAN',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS appointments_account_starts_idx ON appointments (account_id, starts_at);
CREATE INDEX IF NOT EXISTS appointments_lead_id_idx ON appointments (lead_id);

-- Mídia, assinatura, situação do WhatsApp e permissão de editar cards
ALTER TABLE messages ADD COLUMN IF NOT EXISTS author_name varchar(150);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS wa_state varchar(20);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS wa_phone varchar(40);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS wa_state_at timestamptz;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS wa_last_seen_at timestamptz;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS lead_edit boolean NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS product_edit boolean NOT NULL DEFAULT true;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS test_reset boolean NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS agent_template_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS sign_messages boolean NOT NULL DEFAULT true;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS alert_phone varchar(40);
CREATE INDEX IF NOT EXISTS messages_whatsapp_message_id_idx ON messages (whatsapp_message_id);
ALTER TABLE messages ALTER COLUMN whatsapp_message_id TYPE varchar(255);

-- Catálogo de produtos
CREATE TABLE IF NOT EXISTS product_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(120) NOT NULL,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS product_categories_account_idx ON product_categories (account_id);
CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  category_id uuid REFERENCES product_categories(id) ON DELETE SET NULL,
  name varchar(200) NOT NULL,
  description text,
  price double precision,
  promo_price double precision,
  code varchar(60),
  active boolean NOT NULL DEFAULT true,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_account_idx ON products (account_id);
CREATE INDEX IF NOT EXISTS products_category_idx ON products (category_id);
CREATE TABLE IF NOT EXISTS product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  data_url text NOT NULL,
  sort integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS product_images_product_idx ON product_images (product_id);
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS catalog_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE product_images ADD COLUMN IF NOT EXISTS label varchar(60);
ALTER TABLE product_images ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
ALTER TABLE product_images ADD COLUMN IF NOT EXISTS availability varchar(10);
ALTER TABLE product_images ADD COLUMN IF NOT EXISTS lead_time_days integer;
ALTER TABLE products ADD COLUMN IF NOT EXISTS availability varchar(10) NOT NULL DEFAULT 'READY';
ALTER TABLE products ADD COLUMN IF NOT EXISTS lead_time_days integer;
ALTER TABLE products ADD COLUMN IF NOT EXISTS installments jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE products ADD COLUMN IF NOT EXISTS kind varchar(10) NOT NULL DEFAULT 'PHYSICAL';
ALTER TABLE products ADD COLUMN IF NOT EXISTS billing_period varchar(10) NOT NULL DEFAULT 'MONTH';
ALTER TABLE products ADD COLUMN IF NOT EXISTS setup_fee double precision;
ALTER TABLE products ADD COLUMN IF NOT EXISTS commitment_months integer;
ALTER TABLE products ADD COLUMN IF NOT EXISTS trial_days integer;
ALTER TABLE products ADD COLUMN IF NOT EXISTS duration_minutes integer;
ALTER TABLE products ADD COLUMN IF NOT EXISTS pix_price double precision;
ALTER TABLE products ADD COLUMN IF NOT EXISTS pix_note varchar(200);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS product_id uuid REFERENCES products(id) ON DELETE SET NULL;

-- Funil com colunas personalizadas
CREATE TABLE IF NOT EXISTS funnel_columns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  kind varchar(20) NOT NULL DEFAULT 'CUSTOM',
  ai_rule text,
  color varchar(20),
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS funnel_columns_account_idx ON funnel_columns (account_id);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS column_id uuid REFERENCES funnel_columns(id) ON DELETE SET NULL;

-- Áudio: ouvir (OpenAI) e responder por voz (ElevenLabs)
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS openai_key_enc text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS eleven_key_enc text;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS transcribe_audio boolean NOT NULL DEFAULT true;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS voice_replies boolean NOT NULL DEFAULT false;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS voice_id varchar(80);
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS voice_name varchar(120);
ALTER TABLE messages ADD COLUMN IF NOT EXISTS transcript text;

-- Instagram e Facebook (Meta)
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS channel varchar(20) NOT NULL DEFAULT 'WHATSAPP';
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS handle varchar(120);
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS meta_page_id varchar(40);
CREATE TABLE IF NOT EXISTS meta_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  page_id varchar(40) NOT NULL,
  page_name varchar(200),
  page_token_enc text NOT NULL,
  ig_user_id varchar(40),
  ig_username varchar(120),
  messenger_enabled boolean NOT NULL DEFAULT true,
  instagram_enabled boolean NOT NULL DEFAULT true,
  status varchar(20) NOT NULL DEFAULT 'connected',
  last_error text,
  last_event_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS meta_connections_page_idx ON meta_connections (page_id);
CREATE INDEX IF NOT EXISTS meta_connections_account_idx ON meta_connections (account_id);
CREATE INDEX IF NOT EXISTS meta_connections_ig_idx ON meta_connections (ig_user_id);
CREATE TABLE IF NOT EXISTS meta_pending (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  payload_enc text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Vários funis
CREATE TABLE IF NOT EXISTS funnels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS funnels_account_idx ON funnels (account_id);
ALTER TABLE funnel_columns ADD COLUMN IF NOT EXISTS funnel_id uuid REFERENCES funnels(id) ON DELETE CASCADE;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS funnel_id uuid REFERENCES funnels(id) ON DELETE SET NULL;
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS funnel_id uuid;

-- Ações da IA
CREATE TABLE IF NOT EXISTS ai_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  kind varchar(12) NOT NULL DEFAULT 'INFO',
  instructions text,
  appointment_title varchar(120),
  appointment_minutes integer,
  column_id uuid REFERENCES funnel_columns(id) ON DELETE SET NULL,
  handoff boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_actions_account_idx ON ai_actions (account_id);
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS action_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE product_categories ADD COLUMN IF NOT EXISTS primary_action_id uuid;
ALTER TABLE products ADD COLUMN IF NOT EXISTS action_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE products ADD COLUMN IF NOT EXISTS primary_action_id uuid;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_action varchar(120);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS last_action_at timestamptz;

-- Chatbot (menus sem IA)
CREATE TABLE IF NOT EXISTS chatbots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(120) NOT NULL,
  active boolean NOT NULL DEFAULT true,
  trigger varchar(20) NOT NULL DEFAULT 'START',
  keywords jsonb NOT NULL DEFAULT '[]'::jsonb,
  tag_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  skip_tag_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  channels jsonb NOT NULL DEFAULT '["WHATSAPP","INSTAGRAM","MESSENGER"]'::jsonb,
  restart_hours integer NOT NULL DEFAULT 24,
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  fallback_message text,
  max_tries integer NOT NULL DEFAULT 2,
  after_fail varchar(10) NOT NULL DEFAULT 'HUMAN',
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS chatbots_account_idx ON chatbots (account_id);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS bot_id uuid REFERENCES chatbots(id) ON DELETE SET NULL;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS bot_step varchar(40);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS bot_tries integer NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS bot_at timestamptz;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS bot_ended_at timestamptz;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS bot_last_id uuid;

-- Estilo e ritmo da IA
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS style varchar(20) NOT NULL DEFAULT 'FRIENDLY';
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS style_custom text;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS reply_length varchar(10) NOT NULL DEFAULT 'MEDIUM';
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS emoji_level varchar(10) NOT NULL DEFAULT 'LOW';
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS reply_speed varchar(10) NOT NULL DEFAULT 'NATURAL';

-- Vídeo dos produtos (arquivo no bucket)
ALTER TABLE products ADD COLUMN IF NOT EXISTS video_key varchar(300);
ALTER TABLE products ADD COLUMN IF NOT EXISTS video_bytes integer;
ALTER TABLE products ADD COLUMN IF NOT EXISTS video_seconds integer;
ALTER TABLE messages ADD COLUMN IF NOT EXISTS media_key varchar(300);
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS offer_video boolean NOT NULL DEFAULT true;

-- Horário dos consultores (transferência fora do horário)
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS seller_hours jsonb;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS after_hours_message text;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS qualify jsonb;

-- API pública (chaves por conta)
CREATE TABLE IF NOT EXISTS api_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  prefix varchar(16) NOT NULL,
  key_hash varchar(64) NOT NULL UNIQUE,
  last_used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS api_keys_account_idx ON api_keys (account_id);

-- Distribuição: rodízio e turno dos vendedores
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS rotation_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS rotation_batch integer NOT NULL DEFAULT 1;
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS rotation_state jsonb;
ALTER TABLE sellers ADD COLUMN IF NOT EXISTS shift jsonb;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS qualified_at timestamptz;
-- Dados da qualificação (endereço, campos criados pela empresa) coletados pela IA
ALTER TABLE leads ADD COLUMN IF NOT EXISTS qualify_data jsonb;

-- Conversas não lidas
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS last_read_at timestamptz;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS read_in_count integer NOT NULL DEFAULT 0;
-- "Marcar como não lida" (manual): volta a aparecer como não lida até alguém abrir
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS marked_unread boolean NOT NULL DEFAULT false;

-- Grupos do WhatsApp no painel
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS is_group boolean NOT NULL DEFAULT false;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS group_enabled boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS messages_conv_dir_idx ON messages (conversation_id, direction);

-- Recontato automático
CREATE TABLE IF NOT EXISTS followup_settings (
  id varchar(64) PRIMARY KEY,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS fu_count integer NOT NULL DEFAULT 0;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS fu_last_at timestamptz;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS fu_id varchar(40);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS cover_at timestamptz;
-- IA parada (sem crédito etc.): clientes esperando resposta e aviso no painel
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ai_pending_at timestamptz;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS ai_pending_tries integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS leads_ai_pending_idx ON leads (ai_pending_at) WHERE ai_pending_at IS NOT NULL;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ai_error text;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS ai_error_at timestamptz;
-- Login automático pelo RossIA Partners ("Meus sistemas")
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS sso_ref varchar(80);
CREATE INDEX IF NOT EXISTS accounts_sso_ref_idx ON accounts (sso_ref);
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS pending_max_hours integer NOT NULL DEFAULT 24;
-- Histórico do recontato e da cobertura do vendedor (relatório)
CREATE TABLE IF NOT EXISTS followup_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES leads(id) ON DELETE CASCADE,
  followup_id varchar(40),
  followup_name varchar(80),
  seller_id uuid,
  kind varchar(12) NOT NULL,
  attempt integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS followup_events_account_idx ON followup_events (account_id, created_at);
CREATE INDEX IF NOT EXISTS followup_events_lead_idx ON followup_events (lead_id);

-- Planos e serviços (suporte, calls)
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS plan_id uuid;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS max_whatsapp integer NOT NULL DEFAULT 1;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS calls_per_month integer NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS support_access boolean NOT NULL DEFAULT false;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS premium_access boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  description text,
  price varchar(60),
  modules jsonb NOT NULL DEFAULT '[]'::jsonb,
  max_whatsapp integer NOT NULL DEFAULT 1,
  calls_per_month integer NOT NULL DEFAULT 0,
  support_access boolean NOT NULL DEFAULT false,
  premium_access boolean NOT NULL DEFAULT false,
  sort integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plans_account_idx ON plans (account_id);
CREATE TABLE IF NOT EXISTS account_services (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  support_phone varchar(40),
  support_hours varchar(160),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Disparos (envio em massa)
CREATE TABLE IF NOT EXISTS broadcasts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(120) NOT NULL,
  message text NOT NULL,
  drive_file_id uuid,
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  status varchar(12) NOT NULL DEFAULT 'SCHEDULED',
  min_delay integer NOT NULL DEFAULT 40,
  max_delay integer NOT NULL DEFAULT 120,
  window_start varchar(5) NOT NULL DEFAULT '08:00',
  window_end varchar(5) NOT NULL DEFAULT '20:00',
  daily_limit integer NOT NULL DEFAULT 200,
  total integer NOT NULL DEFAULT 0,
  sent integer NOT NULL DEFAULT 0,
  failed integer NOT NULL DEFAULT 0,
  scheduled_at timestamptz,
  next_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  last_error text,
  created_by varchar(150),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS broadcasts_account_idx ON broadcasts (account_id);
CREATE INDEX IF NOT EXISTS broadcasts_status_idx ON broadcasts (status);
CREATE TABLE IF NOT EXISTS broadcast_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id uuid NOT NULL REFERENCES broadcasts(id) ON DELETE CASCADE,
  account_id uuid NOT NULL,
  lead_id uuid,
  conversation_id uuid,
  phone_jid varchar(60) NOT NULL,
  name varchar(200),
  city varchar(120),
  status varchar(10) NOT NULL DEFAULT 'PENDING',
  error text,
  sent_at timestamptz
);
CREATE INDEX IF NOT EXISTS broadcast_recipients_bc_status_idx ON broadcast_recipients (broadcast_id, status);
CREATE INDEX IF NOT EXISTS broadcast_recipients_account_sent_idx ON broadcast_recipients (account_id, sent_at);

-- Drive (arquivos e vídeos)
CREATE TABLE IF NOT EXISTS drive_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(120) NOT NULL,
  parent_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS drive_folders_account_idx ON drive_folders (account_id);
CREATE TABLE IF NOT EXISTS drive_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  folder_id uuid,
  name varchar(200) NOT NULL,
  mime_type varchar(120) NOT NULL,
  size integer NOT NULL,
  kind varchar(10) NOT NULL,
  storage_key varchar(300) NOT NULL,
  created_by varchar(150),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS drive_files_account_idx ON drive_files (account_id, folder_id);

-- Postagens agendadas no Instagram e Facebook
CREATE TABLE IF NOT EXISTS social_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  connection_id uuid REFERENCES meta_connections(id) ON DELETE SET NULL,
  format varchar(12) NOT NULL,
  to_instagram boolean NOT NULL DEFAULT true,
  to_facebook boolean NOT NULL DEFAULT false,
  caption text NOT NULL DEFAULT '',
  media jsonb NOT NULL DEFAULT '[]'::jsonb,
  scheduled_at timestamptz NOT NULL,
  status varchar(12) NOT NULL DEFAULT 'SCHEDULED',
  results jsonb NOT NULL DEFAULT '{}'::jsonb,
  attempts integer NOT NULL DEFAULT 0,
  created_by varchar(150),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS social_posts_account_idx ON social_posts (account_id, scheduled_at);
CREATE INDEX IF NOT EXISTS social_posts_due_idx ON social_posts (status, scheduled_at);

-- Área de membros (aulas gravadas)
CREATE TABLE IF NOT EXISTS member_courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  title varchar(150) NOT NULL,
  description text,
  cover text,
  premium boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT true,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS member_courses_account_idx ON member_courses (account_id);
CREATE TABLE IF NOT EXISTS member_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES member_courses(id) ON DELETE CASCADE,
  title varchar(150) NOT NULL,
  sort integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS member_lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES member_courses(id) ON DELETE CASCADE,
  module_id uuid REFERENCES member_modules(id) ON DELETE CASCADE,
  title varchar(200) NOT NULL,
  description text,
  video_key varchar(300),
  video_url varchar(500),
  drive_file_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  duration_min integer,
  premium boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT true,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS member_lessons_course_idx ON member_lessons (course_id);
CREATE TABLE IF NOT EXISTS member_progress (
  user_id uuid NOT NULL,
  lesson_id uuid NOT NULL REFERENCES member_lessons(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS member_progress_user_lesson_idx ON member_progress (user_id, lesson_id);

-- Calls de acompanhamento
ALTER TABLE account_services ADD COLUMN IF NOT EXISTS call_hours jsonb;
ALTER TABLE account_services ADD COLUMN IF NOT EXISTS call_minutes integer NOT NULL DEFAULT 30;
ALTER TABLE account_services ADD COLUMN IF NOT EXISTS call_link varchar(500);
CREATE TABLE IF NOT EXISTS support_calls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  client_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_name varchar(150),
  phone varchar(40),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  topic text,
  meeting_link varchar(500),
  status varchar(10) NOT NULL DEFAULT 'SCHEDULED',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_calls_provider_idx ON support_calls (provider_account_id, starts_at);
CREATE INDEX IF NOT EXISTS support_calls_client_idx ON support_calls (client_account_id);

-- Até 3 WhatsApps por conta: o 1 fica na conta; o 2 e o 3 aqui (sessão no wa_auth com chaves "s2:" / "s3:")
CREATE TABLE IF NOT EXISTS wa_numbers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  slot integer NOT NULL,
  label varchar(60),
  enabled boolean NOT NULL DEFAULT false,
  state varchar(20),
  phone varchar(40),
  state_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS wa_numbers_account_slot_idx ON wa_numbers (account_id, slot);
ALTER TABLE wa_numbers ADD COLUMN IF NOT EXISTS config jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS wa_slot integer;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS wa_label varchar(60);

-- Agentes de IA (cada conta pode ter vários; o principal nasce da IA que a conta já tinha)
CREATE TABLE IF NOT EXISTS ai_agents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  description text,
  role varchar(20) NOT NULL DEFAULT 'VENDAS',
  role_custom varchar(60),
  objective text,
  active boolean NOT NULL DEFAULT true,
  is_primary boolean NOT NULL DEFAULT false,
  instructions text NOT NULL DEFAULT '',
  style varchar(20) NOT NULL DEFAULT 'FRIENDLY',
  style_custom text,
  reply_length varchar(10) NOT NULL DEFAULT 'MEDIUM',
  emoji_level varchar(10) NOT NULL DEFAULT 'LOW',
  offer_video boolean NOT NULL DEFAULT true,
  qualify jsonb,
  product_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  category_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  action_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_agents_account_idx ON ai_agents (account_id);
ALTER TABLE leads ADD COLUMN IF NOT EXISTS agent_id uuid;
ALTER TABLE leads ADD COLUMN IF NOT EXISTS agent_handoff jsonb;
ALTER TABLE ai_agents ADD COLUMN IF NOT EXISTS routing jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE ai_agents ADD COLUMN IF NOT EXISTS template_id uuid;
CREATE TABLE IF NOT EXISTS agent_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL,
  description text,
  role varchar(20) NOT NULL DEFAULT 'VENDAS',
  role_custom varchar(60),
  objective text,
  active boolean NOT NULL DEFAULT true,
  instructions text NOT NULL DEFAULT '',
  style varchar(20) NOT NULL DEFAULT 'FRIENDLY',
  style_custom text,
  reply_length varchar(10) NOT NULL DEFAULT 'MEDIUM',
  emoji_level varchar(10) NOT NULL DEFAULT 'LOW',
  offer_video boolean NOT NULL DEFAULT true,
  qualify jsonb,
  permissions jsonb NOT NULL DEFAULT '{}'::jsonb,
  routing jsonb NOT NULL DEFAULT '{}'::jsonb,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS agent_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id uuid REFERENCES leads(id) ON DELETE CASCADE,
  agent_id uuid,
  agent_name varchar(80),
  kind varchar(20) NOT NULL,
  detail text,
  meta jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS agent_events_account_idx ON agent_events (account_id, created_at);
CREATE INDEX IF NOT EXISTS agent_events_lead_idx ON agent_events (lead_id);
CREATE TABLE IF NOT EXISTS ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  agent_id uuid,
  model varchar(80) NOT NULL,
  kind varchar(12) NOT NULL,
  input_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_usage_account_idx ON ai_usage (account_id, created_at);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS max_agents integer NOT NULL DEFAULT 1;
ALTER TABLE plans ADD COLUMN IF NOT EXISTS max_agents integer NOT NULL DEFAULT 1;
-- Cada conta com IA configurada ganha o "Agente Comercial" (principal) com as configurações de hoje
INSERT INTO ai_agents (account_id, name, role, objective, is_primary, instructions, style, style_custom, reply_length, emoji_level, offer_video, qualify)
SELECT a.id, 'Agente Comercial', 'VENDAS', 'Atender, qualificar e entregar o cliente pronto para o vendedor.', true,
       s.system_prompt, s.style, s.style_custom, s.reply_length, s.emoji_level, s.offer_video, s.qualify
FROM ai_settings s
JOIN accounts a ON a.id::text = s.id
WHERE NOT EXISTS (SELECT 1 FROM ai_agents g WHERE g.account_id = a.id);

CREATE TABLE IF NOT EXISTS card_machines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name varchar(80) NOT NULL,
  color varchar(20) NOT NULL DEFAULT '#0f172a',
  debit_rate double precision,
  rates jsonb NOT NULL DEFAULT '[]'::jsonb,
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS card_machines_account_idx ON card_machines (account_id);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS sim_tax_rate double precision;
-- Vendedores por funil, funil do agente e avisos de agenda para o vendedor
ALTER TABLE funnels ADD COLUMN IF NOT EXISTS seller_ids jsonb NOT NULL DEFAULT '[]'::jsonb;
-- Funil por palavra-chave da 1ª mensagem (mensagem pronta dos anúncios)
ALTER TABLE funnels ADD COLUMN IF NOT EXISTS keywords jsonb NOT NULL DEFAULT '[]'::jsonb;
-- Funil por anúncio (qualquer anúncio, IDs de anúncios, mover contatos antigos)
ALTER TABLE funnels ADD COLUMN IF NOT EXISTS ad_rule jsonb NOT NULL DEFAULT '{}'::jsonb;
-- Resposta rápida com foto/vídeo do Drive
ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS media_file_id uuid;
ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS media_name varchar(200);
ALTER TABLE quick_replies ADD COLUMN IF NOT EXISTS media_kind varchar(10);
ALTER TABLE ai_settings ADD COLUMN IF NOT EXISTS seller_reminder_minutes integer NOT NULL DEFAULT 30;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS seller_notified_at timestamptz;
ALTER TABLE appointments ADD COLUMN IF NOT EXISTS seller_reminder_sent_at timestamptz;
-- Repostar: repete a postagem a cada N dias, X vezes
ALTER TABLE social_posts ADD COLUMN IF NOT EXISTS repeat_days integer NOT NULL DEFAULT 0;
ALTER TABLE social_posts ADD COLUMN IF NOT EXISTS repeat_left integer NOT NULL DEFAULT 0;

-- Financeiro: integração com o Bling (custos dos produtos)
CREATE TABLE IF NOT EXISTS bling_connections (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  access_token text NOT NULL,
  refresh_token text NOT NULL,
  expires_at timestamptz NOT NULL,
  company_name text,
  connected_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS fin_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  bling_id bigint NOT NULL,
  name text NOT NULL,
  sku text,
  price double precision NOT NULL DEFAULT 0,
  bling_cost double precision NOT NULL DEFAULT 0,
  cost double precision NOT NULL DEFAULT 0,
  cost_source varchar(10) NOT NULL DEFAULT 'BLING',
  cost_updated_by text,
  cost_updated_at timestamptz,
  active boolean NOT NULL DEFAULT true,
  synced_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, bling_id)
);
CREATE TABLE IF NOT EXISTS fin_cost_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES fin_products(id) ON DELETE CASCADE,
  old_cost double precision,
  new_cost double precision NOT NULL,
  user_name text,
  bling_status text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS fin_sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  source varchar(10) NOT NULL,
  bling_id bigint NOT NULL,
  number text,
  sale_date date NOT NULL,
  customer text,
  total double precision NOT NULL DEFAULT 0,
  has_nf boolean NOT NULL DEFAULT false,
  nf_id bigint,
  status text,
  synced_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, source, bling_id)
);
CREATE INDEX IF NOT EXISTS fin_sales_date_idx ON fin_sales (account_id, sale_date);
CREATE TABLE IF NOT EXISTS fin_sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES fin_sales(id) ON DELETE CASCADE,
  bling_product_id bigint,
  sku text,
  name text NOT NULL,
  qty double precision NOT NULL DEFAULT 1,
  total double precision NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS fin_settings (
  account_id uuid PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  tax_rate double precision NOT NULL DEFAULT 0,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE fin_products ADD COLUMN IF NOT EXISTS card_fee double precision NOT NULL DEFAULT 0;
ALTER TABLE fin_sales ADD COLUMN IF NOT EXISTS payment_method text;
ALTER TABLE fin_sales ADD COLUMN IF NOT EXISTS payments jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE fin_sales ADD COLUMN IF NOT EXISTS payment_type varchar(10);
ALTER TABLE fin_sales ADD COLUMN IF NOT EXISTS installments integer NOT NULL DEFAULT 1;
ALTER TABLE fin_sales ADD COLUMN IF NOT EXISTS fee_machine_id uuid;
ALTER TABLE fin_sales ADD COLUMN IF NOT EXISTS fee_amount double precision NOT NULL DEFAULT 0;
ALTER TABLE fin_sales ADD COLUMN IF NOT EXISTS fee_manual boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS fin_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expense_date date NOT NULL,
  category varchar(40) NOT NULL,
  description text,
  amount double precision NOT NULL,
  recurring boolean NOT NULL DEFAULT false,
  end_date date,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS fin_expenses_idx ON fin_expenses (account_id, expense_date);

-- Migrações que rodam uma única vez
CREATE TABLE IF NOT EXISTS app_migrations (key varchar(80) PRIMARY KEY, ran_at timestamptz NOT NULL DEFAULT now());
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM app_migrations WHERE key = 'grant-produtos-v1') THEN
    -- Menu novo "Produtos": libera para parceiros/clientes que já tinham Leads
    UPDATE accounts SET modules = modules || '["produtos"]'::jsonb
      WHERE type <> 'MASTER' AND modules ? 'leads' AND NOT modules ? 'produtos';
    INSERT INTO app_migrations (key) VALUES ('grant-produtos-v1');
  END IF;
  -- Menu novo "Agentes de IA": libera para quem já tinha Configurações
  IF NOT EXISTS (SELECT 1 FROM app_migrations WHERE key = 'grant-agentes-v1') THEN
    UPDATE accounts SET modules = modules || '["agentes"]'::jsonb
      WHERE type <> 'MASTER' AND modules ? 'configuracoes' AND NOT modules ? 'agentes';
    INSERT INTO app_migrations (key) VALUES ('grant-agentes-v1');
  END IF;
  -- Conversas que já existiam começam como lidas
  IF NOT EXISTS (SELECT 1 FROM app_migrations WHERE key = 'read-count-v1') THEN
    UPDATE conversations c SET last_read_at = now(),
      read_in_count = (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id AND m.direction = 'IN');
    INSERT INTO app_migrations (key) VALUES ('read-count-v1');
  END IF;
  -- Simulador de cartão: a conta Master começa com a maquininha Mastercard já preenchida
  IF NOT EXISTS (SELECT 1 FROM app_migrations WHERE key = 'seed-card-machine-v1') THEN
    INSERT INTO card_machines (account_id, name, color, debit_rate, rates)
    SELECT a.id, 'Mastercard', '#0f172a', 0.82,
      '[3.15,4.44,5.27,6.11,6.94,7.77,8.85,9.68,10.51,11.34,12.18,13.01,13.84,14.67,15.50,16.33,17.16,17.99,18.83,19.66,20.49]'::jsonb
    FROM accounts a WHERE a.type = 'MASTER'
      AND NOT EXISTS (SELECT 1 FROM card_machines c WHERE c.account_id = a.id);
    INSERT INTO app_migrations (key) VALUES ('seed-card-machine-v1');
  END IF;
  -- Taxas novas da Cielo (out/2026, Recebimento Automático, até 18x) na conta Master (tabela padrão)
  IF NOT EXISTS (SELECT 1 FROM app_migrations WHERE key = 'cielo-rates-2026-10') THEN
    UPDATE card_machines c SET name = 'Cielo Visa/Master', debit_rate = 0.99, rates = '[3.00,3.74,4.33,4.90,5.49,6.04,6.90,7.54,8.09,8.72,9.24,9.86,10.98,11.60,12.22,12.84,13.46,14.08]'::jsonb, updated_at = now()
      FROM accounts a WHERE a.id = c.account_id AND a.type = 'MASTER' AND c.name IN ('Mastercard', 'Cielo Visa/Master');
    INSERT INTO card_machines (account_id, name, color, debit_rate, rates, sort)
    SELECT a.id, 'Cielo Visa/Master', '#0f172a', 0.99, '[3.00,3.74,4.33,4.90,5.49,6.04,6.90,7.54,8.09,8.72,9.24,9.86,10.98,11.60,12.22,12.84,13.46,14.08]'::jsonb, 0 FROM accounts a
      WHERE a.type = 'MASTER' AND NOT EXISTS (SELECT 1 FROM card_machines c WHERE c.account_id = a.id AND c.name = 'Cielo Visa/Master');
    INSERT INTO card_machines (account_id, name, color, debit_rate, rates, sort)
    SELECT a.id, m.name, m.color, m.debit, m.rates::jsonb, m.sort FROM accounts a
      CROSS JOIN (VALUES ('Cielo Elo', '#b45309', 2.00::double precision, '[4.43,5.39,5.98,6.55,7.14,7.69,8.55,9.19,9.74,10.37,10.89,11.51,12.63,13.25,13.87,14.49,15.11,15.73]', 1),
                         ('Cielo Amex', '#1d4ed8', NULL::double precision, '[5.38,6.34,6.93,7.50,8.09,8.64,9.50,10.14,10.69,11.32,11.84,12.46,13.58,14.20,14.82,15.44,16.06,16.68]', 2),
                         ('Cielo Diners', '#475569', NULL::double precision, '[4.88,7.25,7.84,8.41,9.00,9.55,10.13,10.77,11.32,11.95,12.47,13.09]', 3)) AS m(name, color, debit, rates, sort)
      WHERE a.type = 'MASTER' AND NOT EXISTS (SELECT 1 FROM card_machines c WHERE c.account_id = a.id AND c.name = m.name);
    INSERT INTO app_migrations (key) VALUES ('cielo-rates-2026-10');
  END IF;
END $$;
`;

const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  // Roda em duas transações: os novos valores de enum precisam estar
  // "confirmados" antes de serem usados como DEFAULT de coluna.
  await client.query(enumSql);
  await client.query(sql);
  console.log("[init-db] Tabelas prontas.");
} catch (err) {
  console.error("[init-db] Erro ao criar tabelas:", err);
  process.exit(1);
} finally {
  await client.end().catch(() => {});
}
