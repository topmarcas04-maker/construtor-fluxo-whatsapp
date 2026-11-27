"use client";

import { useCallback, useEffect, useState } from "react";
import { Bot, Trash2, Plus, Check, Pencil, KeyRound, CalendarDays, AudioLines, Play, Loader2, Repeat, Clock, Paperclip, X } from "lucide-react";
import { DrivePicker } from "@/components/drive/DrivePicker";
import { ActionsTab } from "@/components/settings/ActionsTab";
import { FollowupTab } from "@/components/settings/FollowupTab";
import { ApiTab } from "@/components/settings/ApiTab";
import { StyleCard, AiTester } from "@/components/settings/AiStyle";
import { SellerHoursCard, ShiftEditor } from "@/components/settings/SellerHours";
import { QualifyCard } from "@/components/settings/QualifyCard";
import type { QualifySettings } from "@/lib/ai/qualify";
import type { SellerHours } from "@/lib/ai/hours";
import { DEFAULT_SELLER_HOURS, normalizeSellerHours, hoursText } from "@/lib/ai/hours";
import { REMINDER_OPTIONS } from "@/components/agenda/types";
import type { QuickReply, Seller, Tag } from "@/lib/types/sdr";
import { TAG_COLOR_CLASSES, TAG_DOT_CLASSES, SALE_TYPE_LABEL } from "@/lib/types/sdr";
import {
  Page,
  PageHeader,
  Card,
  Tabs,
  Button,
  Field,
  Input,
  Select,
  Textarea,
  Toggle,
  Badge,
  EmptyState,
  ErrorNote,
} from "@/components/ui";

type TabKey = "ia" | "acoes" | "recontato" | "whatsapp" | "vendedores" | "distribuicao" | "etiquetas" | "respostas" | "api";

interface Rule {
  id: string;
  region: string | null;
  saleType: "ANY" | "WHOLESALE" | "RETAIL";
  priority: number;
  active: boolean;
  seller: Seller;
}

interface AiSettings {
  systemPrompt: string;
  enabled: boolean;
  model: string;
  handoffMessage: string;
  notifySeller: boolean;
  sellerReminderMinutes?: number;
  schedulingEnabled: boolean;
  businessHours: string | null;
  reminderMessage: string;
  reminderMinutesBefore: number;
  signMessages: boolean;
  alertPhone: string | null;
  pendingMaxHours?: number;
  integration: {
    source: "OWN" | "PARENT" | "NONE";
    ownKeyHint: string | null;
    usesEnvKey: boolean;
    parentName: string | null;
    ready: boolean;
    reason: string;
    providerName: string | null;
  };
  transcribeAudio: boolean;
  voiceReplies: boolean;
  voiceId: string | null;
  voiceName: string | null;
  style: string;
  styleCustom: string | null;
  replyLength: string;
  emojiLevel: string;
  replySpeed: string;
  offerVideo: boolean;
  sellerHours: SellerHours;
  afterHoursMessage: string;
  qualify: QualifySettings;
  voice: {
    openai: VoiceKeyInfo;
    eleven: VoiceKeyInfo;
  };
}

interface VoiceKeyInfo {
  ready: boolean;
  reason: string;
  providerName: string | null;
  ownKeyHint: string | null;
}

const MODELS = [
  { value: "claude-sonnet-4-5", label: "Claude Sonnet 4.5 — equilibrado (recomendado)" },
  { value: "claude-haiku-4-5", label: "Claude Haiku 4.5 — mais rápido e barato" },
  { value: "claude-opus-4-5", label: "Claude Opus 4.5 — mais inteligente, mais caro" },
];

const TAG_COLORS = ["blue", "green", "orange", "red", "purple", "gray"];

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Algo deu errado");
  return data;
}

// ---------------------------------------------------------------------------
function IntegrationCard({ s, onChanged }: { s: AiSettings; onChanged: (next: AiSettings) => void }) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const i = s.integration;

  const saveKey = async (value: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const next = await api("/api/sdr/settings", "PUT", { apiKey: value });
      onChanged(next);
      setKey("");
      setMsg({ ok: true, text: value ? "Chave salva." : "Chave removida." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setMsg(null);
    const r = await api("/api/sdr/settings/test", "POST").catch((e) => ({ ok: false, error: (e as Error).message }));
    setMsg(r.ok ? { ok: true, text: `Funcionando! (integração de ${r.provider})` } : { ok: false, text: r.error });
    setBusy(false);
  };

  return (
    <div className="rounded-xl border border-slate-200 p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold text-slate-900">
          <KeyRound size={17} /> Integração de IA
        </p>
        {i.ready ? <Badge tone="green">Pronta</Badge> : i.source === "NONE" ? <Badge>Sem IA</Badge> : <Badge tone="amber">Falta a chave</Badge>}
      </div>

      {i.source === "NONE" && (
        <p className="text-sm text-slate-600">
          A IA não foi liberada para esta conta. Quem te cadastrou pode liberar em Parceiros/Clientes.
        </p>
      )}

      {i.source === "PARENT" && (
        <p className="text-sm text-slate-600">
          Esta conta usa a integração de IA de <b>{i.providerName || i.parentName}</b>. Não precisa cadastrar chave.
          {!i.ready && " (A conta responsável ainda não cadastrou a chave dela.)"}
        </p>
      )}

      {i.source === "OWN" && (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">
            Esta conta usa a <b>própria</b> chave da Anthropic (console.anthropic.com → API Keys). O consumo é cobrado na
            conta de quem é dono da chave.
          </p>
          {i.ownKeyHint ? (
            <p className="text-sm">
              Chave cadastrada: <code className="rounded bg-slate-100 px-1.5 py-0.5">{i.ownKeyHint}</code>
            </p>
          ) : i.usesEnvKey ? (
            <p className="text-sm text-slate-500">Usando a chave configurada no servidor (ANTHROPIC_API_KEY).</p>
          ) : (
            <p className="text-sm text-amber-700">
              Nenhuma chave cadastrada aqui. Se você colocou a chave só no Railway (motor), cole-a aqui também para o painel
              reconhecer e para testar.
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Input
              type="password"
              className="max-w-md"
              placeholder={i.ownKeyHint ? "Colar nova chave para trocar" : "Cole aqui a chave sk-ant-..."}
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
            <Button onClick={() => saveKey(key)} disabled={busy || !key.trim()}>
              Salvar chave
            </Button>
            {i.ownKeyHint && (
              <Button variant="ghost" onClick={() => confirm("Remover a chave?") && saveKey("")} disabled={busy}>
                Remover
              </Button>
            )}
          </div>
        </div>
      )}

      {i.source !== "NONE" && (
        <div className="mt-3 flex items-center gap-3">
          <Button variant="secondary" onClick={test} disabled={busy || !i.ready}>
            Testar integração
          </Button>
          {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</span>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
function VoiceKeyRow({
  label,
  info,
  source,
  field,
  placeholder,
  provider,
  onChanged,
}: {
  label: string;
  info: VoiceKeyInfo;
  source: "OWN" | "PARENT" | "NONE";
  field: "openaiKey" | "elevenKey";
  placeholder: string;
  provider: "openai" | "eleven";
  onChanged: (next: AiSettings) => void;
}) {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const saveKey = async (value: string) => {
    setBusy(true);
    setMsg(null);
    try {
      onChanged(await api("/api/sdr/settings", "PUT", { [field]: value }));
      setKey("");
      setMsg({ ok: true, text: value ? "Chave salva." : "Chave removida." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setMsg(null);
    const r = await api("/api/sdr/settings/voice-test", "POST", { provider }).catch((e) => ({ ok: false, error: (e as Error).message }));
    setMsg(r.ok ? { ok: true, text: "Funcionando!" } : { ok: false, text: r.error });
    setBusy(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-slate-700">{label}</span>
        {info.ready ? <Badge tone="green">Pronta</Badge> : source === "NONE" ? <Badge>Indisponível</Badge> : <Badge tone="amber">Falta a chave</Badge>}
      </div>
      {source === "PARENT" && (
        <p className="text-sm text-slate-600">
          Usa a chave de <b>{info.providerName || "quem cadastrou esta conta"}</b>.
          {!info.ready && " (Ainda não cadastrada lá.)"}
        </p>
      )}
      {source === "OWN" && (
        <>
          {info.ownKeyHint && (
            <p className="text-sm">
              Chave cadastrada: <code className="rounded bg-slate-100 px-1.5 py-0.5">{info.ownKeyHint}</code>
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Input
              type="password"
              className="max-w-md"
              placeholder={info.ownKeyHint ? "Colar nova chave para trocar" : placeholder}
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
            <Button onClick={() => saveKey(key)} disabled={busy || !key.trim()}>
              Salvar chave
            </Button>
            {info.ownKeyHint && (
              <Button variant="ghost" onClick={() => confirm("Remover a chave?") && saveKey("")} disabled={busy}>
                Remover
              </Button>
            )}
          </div>
        </>
      )}
      {source !== "NONE" && (
        <div className="flex items-center gap-3">
          <Button variant="secondary" onClick={test} disabled={busy || !info.ready}>
            Testar
          </Button>
          {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</span>}
        </div>
      )}
    </div>
  );
}

interface VoiceOption {
  id: string;
  name: string;
  description: string;
}

function VoiceCard({
  s,
  onChanged,
  save,
}: {
  s: AiSettings;
  onChanged: (next: AiSettings) => void;
  save: (patch: Partial<AiSettings>) => Promise<void>;
}) {
  const source = s.integration.source;
  const [voices, setVoices] = useState<VoiceOption[] | null>(null);
  const [loadingVoices, setLoadingVoices] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);

  const loadVoices = useCallback(async () => {
    setLoadingVoices(true);
    setVoiceError(null);
    try {
      setVoices(await api("/api/sdr/settings/voices", "GET"));
    } catch (e) {
      setVoiceError((e as Error).message);
    } finally {
      setLoadingVoices(false);
    }
  }, []);

  useEffect(() => {
    if (s.voice.eleven.ready && voices === null) loadVoices();
  }, [s.voice.eleven.ready, voices, loadVoices]);

  const preview = async () => {
    if (!s.voiceId) return;
    setPreviewing(true);
    setVoiceError(null);
    try {
      const r = await fetch("/api/sdr/settings/voices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voiceId: s.voiceId }),
      });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Não consegui gerar a amostra");
      const url = URL.createObjectURL(await r.blob());
      const audio = new Audio(url);
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (e) {
      setVoiceError((e as Error).message);
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 p-5">
      <p className="mb-1 flex items-center gap-2 font-semibold text-slate-900">
        <AudioLines size={17} /> Áudio: ouvir e responder por voz
      </p>
      <p className="mb-4 text-sm text-slate-600">
        A IA do Claude lê texto; para entender áudios usamos a OpenAI (transforma a voz em texto) e para responder falando
        usamos a ElevenLabs (voz natural). Cada uma tem a própria chave e cobra pelo uso.
      </p>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-lg bg-slate-50 p-4">
          <p className="font-medium text-slate-900">1. Entender os áudios dos clientes</p>
          <VoiceKeyRow
            label="Chave da OpenAI (platform.openai.com → API keys)"
            info={s.voice.openai}
            source={source}
            field="openaiKey"
            placeholder="Cole aqui a chave sk-..."
            provider="openai"
            onChanged={onChanged}
          />
          <Toggle
            checked={s.transcribeAudio}
            onChange={(v) => save({ transcribeAudio: v })}
            label="Transcrever áudios dos clientes"
          />
          <p className="text-xs text-slate-500">O texto do áudio aparece embaixo do áudio na conversa e a IA responde com base nele.</p>
        </div>

        <div className="space-y-4 rounded-lg bg-slate-50 p-4">
          <p className="font-medium text-slate-900">2. Responder em áudio</p>
          <VoiceKeyRow
            label="Chave da ElevenLabs (elevenlabs.io → API Keys)"
            info={s.voice.eleven}
            source={source}
            field="elevenKey"
            placeholder="Cole aqui a chave da ElevenLabs"
            provider="eleven"
            onChanged={(next) => {
              onChanged(next);
              setVoices(null);
            }}
          />
          <Field label="Voz da atendente">
            <div className="flex gap-2">
              <Select
                value={s.voiceId || ""}
                disabled={!voices?.length}
                onChange={(e) => {
                  const v = voices?.find((x) => x.id === e.target.value);
                  save({ voiceId: v?.id || null, voiceName: v?.name || null });
                }}
              >
                <option value="">{loadingVoices ? "Carregando vozes..." : voices?.length ? "Escolha uma voz" : "Cadastre a chave para ver as vozes"}</option>
                {s.voiceId && !voices?.some((v) => v.id === s.voiceId) && <option value={s.voiceId}>{s.voiceName || s.voiceId}</option>}
                {voices?.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                    {v.description ? ` — ${v.description}` : ""}
                  </option>
                ))}
              </Select>
              <Button variant="secondary" onClick={preview} disabled={!s.voiceId || previewing} title="Ouvir uma amostra">
                {previewing ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />}
              </Button>
            </div>
          </Field>
          {voiceError && <p className="text-sm text-red-600">{voiceError}</p>}
          <Toggle
            checked={s.voiceReplies}
            onChange={(v) => save({ voiceReplies: v })}
            label="Quando o cliente mandar áudio, responder em áudio"
          />
          <p className="text-xs text-slate-500">
            Se o cliente escrever, a IA responde por escrito. Se a voz falhar por algum motivo, a resposta vai em texto.
          </p>
        </div>
      </div>
    </div>
  );
}

function AiTab() {
  const [s, setS] = useState<AiSettings | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/sdr/settings").then((r) => r.json()).then(setS);
  }, []);

  if (!s) return <p className="p-6 text-sm text-slate-400">Carregando...</p>;

  const save = async (patch?: Partial<AiSettings>) => {
    setSaving(true);
    setError(null);
    try {
      const next = { ...s, ...patch };
      const { integration: _i, voice: _v, ...body } = next;
      void _i;
      void _v;
      setS(await api("/api/sdr/settings", "PUT", body));
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const isCustomModel = !MODELS.some((m) => m.value === s.model);
  const noAi = s.integration.source === "NONE";

  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-violet-100 bg-violet-50/60 p-5">
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-violet-600 shadow-sm">
            <Bot size={26} />
          </span>
          <div>
            <p className="font-semibold text-slate-900">Agente ativo (atendimento automático)</p>
            <p className="text-sm text-slate-600">
              Os Agentes de IA respondem cada nova mensagem, qualificam o lead, marcam horários na agenda e passam para um vendedor na hora certa.
            </p>
          </div>
        </div>
        <Toggle
          checked={s.enabled && !noAi}
          onChange={(v) => !noAi && save({ enabled: v })}
          label={noAi ? "Indisponível" : s.enabled ? "Ligado" : "Desligado"}
        />
      </div>

      <IntegrationCard s={s} onChanged={setS} />

      <VoiceCard s={s} onChanged={setS} save={save} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Field label="Modelo de IA" hint="Sonnet atende bem a maioria dos casos.">
          <Select
            value={isCustomModel ? "__custom" : s.model}
            onChange={(e) => setS({ ...s, model: e.target.value === "__custom" ? "" : e.target.value })}
          >
            {MODELS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
            <option value="__custom">Outro (digitar o nome)</option>
          </Select>
          {isCustomModel && (
            <Input className="mt-2" placeholder="ex.: claude-sonnet-4-5" value={s.model} onChange={(e) => setS({ ...s, model: e.target.value })} />
          )}
        </Field>
        <Field label="Avisar o vendedor" hint="Manda um resumo do lead no WhatsApp do vendedor quando ele receber um lead.">
          <div className="pt-2">
            <Toggle checked={s.notifySeller} onChange={(v) => setS({ ...s, notifySeller: v })} label={s.notifySeller ? "Sim, avisar no WhatsApp dele" : "Não avisar"} />
          </div>
        </Field>
        <Field label="Lembrete do vendedor antes do horário" hint="Avisa o vendedor no WhatsApp antes de cada ligação/visita da Agenda. Ele também recebe aviso quando a IA marca ou remarca um horário.">
          <select
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
            value={String(s.sellerReminderMinutes ?? 30)}
            onChange={(e) => setS({ ...s, sellerReminderMinutes: Number(e.target.value) })}
          >
            <option value="0">Não lembrar</option>
            <option value="10">10 minutos antes</option>
            <option value="15">15 minutos antes</option>
            <option value="30">30 minutos antes</option>
            <option value="60">1 hora antes</option>
            <option value="120">2 horas antes</option>
            <option value="1440">1 dia antes</option>
          </select>
        </Field>
        <Field label="Vídeo dos produtos" hint='Quando o cliente se interessa por um produto com vídeo, a IA pergunta "quer ver um vídeo dela?" e envia se ele aceitar.'>
          <div className="pt-2">
            <Toggle
              checked={s.offerVideo !== false}
              onChange={(v) => setS({ ...s, offerVideo: v })}
              label={s.offerVideo !== false ? "IA oferece o vídeo" : "Só envia se o cliente pedir"}
            />
          </div>
        </Field>
      </div>

      <StyleCard
        v={{ style: s.style, styleCustom: s.styleCustom, replyLength: s.replyLength, emojiLevel: s.emojiLevel, replySpeed: s.replySpeed }}
        onChange={(patch) => setS({ ...s, ...patch })}
      />

      <QualifyCard q={s.qualify} onChange={(qualify) => setS({ ...s, qualify })} />

      <Field
        label="Instruções do Agente Principal"
        hint="Explique como a empresa funciona, o jeito de falar, o que perguntar e quando passar para um vendedor. Preços e condições que o agente pode informar também entram aqui. O estilo, a qualificação e estas instruções são do Agente Principal; para criar outros agentes (pós-venda, financeiro...), use o menu Agentes de IA."
      >
        <Textarea rows={12} value={s.systemPrompt} onChange={(e) => setS({ ...s, systemPrompt: e.target.value })} />
      </Field>

      <AiTester
        draft={{ systemPrompt: s.systemPrompt, style: s.style, styleCustom: s.styleCustom, replyLength: s.replyLength, emojiLevel: s.emojiLevel, offerVideo: s.offerVideo, replySpeed: s.replySpeed, model: s.model, handoffMessage: s.handoffMessage, sellerHours: s.sellerHours, afterHoursMessage: s.afterHoursMessage, qualify: s.qualify }}
        disabled={noAi ? "Esta conta está sem IA" : !s.integration.ready ? "Configure a chave da IA para testar" : null}
      />

      <Field label="Mensagem ao transferir para o vendedor" hint="Use {vendedor} para o nome do vendedor. Deixe vazio para não enviar nada.">
        <Textarea rows={2} value={s.handoffMessage} onChange={(e) => setS({ ...s, handoffMessage: e.target.value })} />
      </Field>

      <SellerHoursCard hours={s.sellerHours} message={s.afterHoursMessage} onChange={(patch) => setS({ ...s, ...patch })} />

      <div className="rounded-xl border border-slate-200 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 font-semibold text-slate-900">
            <CalendarDays size={17} /> Agenda
          </p>
          <Toggle
            checked={s.schedulingEnabled}
            onChange={(v) => setS({ ...s, schedulingEnabled: v })}
            label={s.schedulingEnabled ? "A IA pode marcar horários" : "A IA não marca horários"}
          />
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Horário de atendimento" hint="A IA só oferece horários dentro disso.">
            <Textarea
              rows={3}
              placeholder="Ex.: Segunda a sexta das 9h às 18h, sábado das 9h às 12h. Visitas duram 30 minutos."
              value={s.businessHours || ""}
              onChange={(e) => setS({ ...s, businessHours: e.target.value })}
            />
          </Field>
          <div className="space-y-3">
            <Field label="Mensagem automática (padrão dos novos agendamentos)" hint="Use {nome}, {data}, {hora}, {assunto} e {vendedor}.">
              <Textarea rows={3} value={s.reminderMessage} onChange={(e) => setS({ ...s, reminderMessage: e.target.value })} />
            </Field>
            <Field label="Quando enviar">
              <Select value={s.reminderMinutesBefore} onChange={(e) => setS({ ...s, reminderMinutesBefore: Number(e.target.value) })}>
                {REMINDER_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </div>
      </div>

      <ErrorNote message={error} />
      <div className="flex justify-end">
        <Button onClick={() => save()} disabled={saving}>
          {saved ? (
            <>
              <Check size={16} /> Salvo
            </>
          ) : saving ? (
            "Salvando..."
          ) : (
            "Salvar"
          )}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function WhatsAppPrefsTab() {
  const [sign, setSign] = useState<boolean | null>(null);
  const [phone, setPhone] = useState("");
  const [maxHours, setMaxHours] = useState(24);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/sdr/settings")
      .then((r) => r.json())
      .then((s: AiSettings) => {
        setSign(s.signMessages !== false);
        setPhone(s.alertPhone || "");
        setMaxHours(s.pendingMaxHours ?? 24);
      });
  }, []);

  if (sign === null) return <p className="p-6 text-sm text-slate-400">Carregando...</p>;

  const save = async () => {
    setError(null);
    try {
      await api("/api/sdr/settings", "PUT", { signMessages: sign, alertPhone: phone, pendingMaxHours: maxHours });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-6 p-6">
      <div className="rounded-xl border border-slate-200 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-semibold text-slate-900">Mostrar o nome de quem está atendendo</p>
            <p className="mt-1 text-sm text-slate-600">
              As mensagens enviadas pelo painel saem com o nome do vendedor em negrito no começo. O cliente vê assim no
              WhatsApp:
            </p>
            <div className="mt-3 inline-block rounded-xl rounded-br-sm bg-[#d9fdd3] px-3 py-2 text-sm text-slate-800 shadow-sm">
              <b>Fernando:</b>
              <br />
              Olá! Tudo bem? Posso te ajudar?
            </div>
          </div>
          <Toggle checked={sign} onChange={setSign} label={sign ? "Ligado" : "Desligado"} />
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 p-5">
        <p className="font-semibold text-slate-900">Alertas (WhatsApp desconectado e IA parada)</p>
        <p className="mt-1 mb-3 text-sm text-slate-600">
          Se o WhatsApp desta conta cair (celular sem internet, saiu pelo celular) ou se a IA parar de responder (ex.: acabou o
          crédito da chave), enviamos um aviso para este número e aparece uma faixa vermelha no painel. Quando a IA voltar,
          avisamos de novo.
        </p>
        <Input
          className="max-w-sm"
          placeholder="WhatsApp com DDD (ex.: 35999998888)"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </div>

      <div className="rounded-xl border border-slate-200 p-5">
        <p className="font-semibold text-slate-900">Clientes que esperaram enquanto a IA estava parada</p>
        <p className="mt-1 mb-3 text-sm text-slate-600">
          Quem escrever com a IA parada entra numa fila. O sistema tenta de novo a cada 5 minutos e, quando a IA voltar, responde
          todos automaticamente (começando com &quot;Desculpe a demora&quot;). Quem esperar mais do que o limite abaixo passa para a
          equipe e aparece como não lida no painel.
        </p>
        <div className="flex items-center gap-2 text-sm text-slate-700">
          Passar para a equipe depois de
          <Input
            type="number"
            min={1}
            max={720}
            value={maxHours}
            onChange={(e) => setMaxHours(Number(e.target.value) || 24)}
            className="!w-24"
          />
          horas esperando
        </div>
      </div>

      <ErrorNote message={error} />
      <div className="flex justify-end">
        <Button onClick={save}>
          {saved ? (
            <>
              <Check size={16} /> Salvo
            </>
          ) : (
            "Salvar"
          )}
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function SellersTab() {
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => fetch("/api/sdr/sellers").then((r) => r.json()).then(setSellers), []);
  useEffect(() => {
    load();
  }, [load]);

  const add = async () => {
    if (!name.trim()) return;
    setError(null);
    try {
      await api("/api/sdr/sellers", "POST", { name, phone });
      setName("");
      setPhone("");
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-5 p-6">
      <p className="text-sm text-slate-600">
        Vendedores que recebem os leads. O WhatsApp de cada um é usado para avisar quando chega um lead novo.
      </p>
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto]">
        <Input placeholder="Nome do vendedor" value={name} onChange={(e) => setName(e.target.value)} />
        <Input placeholder="WhatsApp com DDD (ex.: 35999998888)" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Button onClick={add}>
          <Plus size={16} /> Adicionar
        </Button>
      </div>
      <ErrorNote message={error} />
      <div className="overflow-hidden rounded-xl border border-slate-200">
        {sellers.length === 0 ? (
          <EmptyState title="Nenhum vendedor cadastrado" />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Nome</th>
                <th className="px-4 py-3">WhatsApp</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sellers.map((s) =>
                editing === s.id ? (
                  <tr key={s.id}>
                    <td className="px-4 py-2">
                      <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
                    </td>
                    <td className="px-4 py-2">
                      <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} />
                    </td>
                    <td />
                    <td className="px-4 py-2 text-right">
                      <Button
                        onClick={async () => {
                          await api(`/api/sdr/sellers/${s.id}`, "PATCH", { name: editName, phone: editPhone });
                          setEditing(null);
                          load();
                        }}
                      >
                        Salvar
                      </Button>
                    </td>
                  </tr>
                ) : (
                  <tr key={s.id}>
                    <td className="px-4 py-3 font-medium text-slate-800">{s.name}</td>
                    <td className="px-4 py-3 text-slate-600">{s.phone || <span className="text-slate-400">—</span>}</td>
                    <td className="px-4 py-3">
                      <button
                        onClick={async () => {
                          await api(`/api/sdr/sellers/${s.id}`, "PATCH", { active: !s.active });
                          load();
                        }}
                      >
                        {s.active ? <Badge tone="green">Ativo</Badge> : <Badge>Inativo</Badge>}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          onClick={() => {
                            setEditing(s.id);
                            setEditName(s.name);
                            setEditPhone(s.phone || "");
                          }}
                        >
                          <Pencil size={15} />
                        </Button>
                        <Button
                          variant="ghost"
                          onClick={async () => {
                            if (!confirm(`Excluir ${s.name}? Os leads dele ficam sem vendedor.`)) return;
                            await api(`/api/sdr/sellers/${s.id}`, "DELETE");
                            load();
                          }}
                        >
                          <Trash2 size={15} className="text-red-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function RulesTab() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [region, setRegion] = useState("");
  const [saleType, setSaleType] = useState("ANY");
  const [sellerId, setSellerId] = useState("");
  const [priority, setPriority] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [rotation, setRotation] = useState<{ enabled: boolean; batch: number } | null>(null);
  const [shifts, setShifts] = useState<Record<string, SellerHours>>({});
  const [savedShift, setSavedShift] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [r, s, st] = await Promise.all([
      fetch("/api/sdr/rules").then((x) => x.json()),
      fetch("/api/sdr/sellers").then((x) => x.json()),
      fetch("/api/sdr/settings").then((x) => (x.ok ? x.json() : null)),
    ]);
    setRules(r);
    setSellers(s);
    setShifts(Object.fromEntries((s as (Seller & { shift?: unknown })[]).map((x) => [x.id, normalizeSellerHours(x.shift ?? { ...DEFAULT_SELLER_HOURS })])));
    if (st) setRotation({ enabled: Boolean(st.rotationEnabled), batch: st.rotationBatch || 1 });
  }, []);

  const saveRotation = async (next: { enabled: boolean; batch: number }) => {
    setRotation(next);
    try {
      await api("/api/sdr/settings", "PUT", { rotationEnabled: next.enabled, rotationBatch: next.batch });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const saveShift = async (id: string, v: SellerHours) => {
    try {
      await api(`/api/sdr/sellers/${id}`, "PATCH", { shift: v });
      setSavedShift(id);
      setTimeout(() => setSavedShift(null), 2000);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  // Vendedores que aparecem nas regras (os que recebem leads)
  const ruleSellers = sellers.filter((s) => rules.some((r) => r.seller?.id === s.id || (r as unknown as { sellerId?: string }).sellerId === s.id));
  useEffect(() => {
    load();
  }, [load]);

  const add = async () => {
    setError(null);
    if (!sellerId) return setError("Escolha o vendedor");
    try {
      await api("/api/sdr/rules", "POST", { region: region || null, saleType, sellerId, priority });
      setRegion("");
      setPriority(0);
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <div className="space-y-5 p-6">
      <p className="text-sm text-slate-600">
        Quando a IA (ou o chatbot) passa um lead para vendedor, estas regras escolhem quem recebe: pela <b>cidade/região</b> e pelo{" "}
        <b>tipo de compra</b>. Regra com cidade ganha da regra sem cidade; depois ganha a <b>maior prioridade</b>. Vendedores que empatam
        (mesma cidade e mesma prioridade) dividem os leads pelo <b>rodízio</b> abaixo.
      </p>
      <div className="hidden gap-3 px-1 text-xs font-semibold uppercase tracking-wide text-slate-500 md:grid md:grid-cols-[1.3fr_1fr_1fr_110px_auto]">
        <span>Cidade/região (vazio = todas)</span>
        <span>Tipo de compra</span>
        <span>Vendedor</span>
        <span title="Número maior ganha. Use o mesmo número para dividir os leads entre vendedores.">Prioridade</span>
        <span className="w-[110px]" />
      </div>
      <div className="-mt-3 grid gap-3 md:grid-cols-[1.3fr_1fr_1fr_110px_auto]">
        <Input placeholder="Cidade ou região (ex.: Varginha)" value={region} onChange={(e) => setRegion(e.target.value)} />
        <Select value={saleType} onChange={(e) => setSaleType(e.target.value)}>
          <option value="ANY">Qualquer tipo</option>
          <option value="RETAIL">Varejo</option>
          <option value="WHOLESALE">Atacado</option>
        </Select>
        <Select value={sellerId} onChange={(e) => setSellerId(e.target.value)}>
          <option value="">Vendedor...</option>
          {sellers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Input
          type="number"
          title="Prioridade: número maior ganha. Mesmo número = dividem os leads (rodízio)."
          placeholder="Prioridade"
          value={priority}
          onChange={(e) => setPriority(Number(e.target.value))}
        />
        <Button onClick={add}>
          <Plus size={16} /> Adicionar
        </Button>
      </div>
      <ErrorNote message={error} />
      <div className="overflow-hidden rounded-xl border border-slate-200">
        {rules.length === 0 ? (
          <EmptyState
            title="Nenhuma regra ainda"
            text="Sem regras, o lead transferido fica sem vendedor e aparece como Lead quente para alguém assumir."
          />
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Região</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Vendedor</th>
                <th className="px-4 py-3">Prioridade</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rules.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium text-slate-800">{r.region || "Qualquer região"}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {r.saleType === "ANY" ? "Qualquer tipo" : SALE_TYPE_LABEL[r.saleType]}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{r.seller?.name}</td>
                  <td className="px-4 py-3 text-slate-600">{r.priority}</td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        await api(`/api/sdr/rules/${r.id}`, "DELETE");
                        load();
                      }}
                    >
                      <Trash2 size={15} className="text-red-500" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {rotation && (
        <div className="rounded-xl border border-slate-200 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 font-semibold text-slate-900">
                <Repeat size={17} /> Rodízio entre vendedores
              </p>
              <p className="mt-1 max-w-2xl text-sm text-slate-500">
                Quando mais de um vendedor serve para o lead (mesma cidade/tipo e mesma prioridade), eles se revezam.
              </p>
            </div>
            <Toggle checked={rotation.enabled} onChange={(v) => saveRotation({ ...rotation, enabled: v })} label={rotation.enabled ? "Ligado" : "Desligado"} />
          </div>
          {rotation.enabled && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-slate-700">
              Cada vendedor recebe
              <input
                type="number"
                min={1}
                max={50}
                value={rotation.batch}
                onChange={(e) => setRotation({ ...rotation, batch: Math.max(1, Math.min(50, Number(e.target.value) || 1)) })}
                onBlur={() => saveRotation(rotation)}
                className="w-20 rounded-lg border border-slate-300 px-2 py-1.5 text-center outline-none focus:border-[var(--accent)]"
              />
              lead(s) seguidos antes de passar para o próximo.
              <span className="text-xs text-slate-400">(ex.: 2 → João, João, Maria, Maria, João...)</span>
            </div>
          )}
          {!rotation.enabled && (
            <p className="mt-3 text-xs text-slate-400">Desligado: entre vendedores empatados, recebe sempre o mesmo (o primeiro da lista).</p>
          )}
        </div>
      )}

      {ruleSellers.length > 0 && (
        <div className="rounded-xl border border-slate-200 p-5">
          <p className="flex items-center gap-2 font-semibold text-slate-900">
            <Clock size={17} /> Turno de cada vendedor (opcional)
          </p>
          <p className="mt-1 max-w-3xl text-sm text-slate-500">
            Com turno ligado, o vendedor só recebe leads no horário dele. Fora do turno de todos, o lead vai para quem entra primeiro. Vendedor sem turno recebe a
            qualquer hora.
          </p>
          <div className="mt-4 space-y-3">
            {ruleSellers.map((sl) => {
              const v = shifts[sl.id] || { ...DEFAULT_SELLER_HOURS };
              return (
                <div key={sl.id} className="rounded-lg border border-slate-100 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-slate-800">
                      {sl.name}
                      <span className="ml-2 text-xs font-normal text-slate-500">{v.enabled ? hoursText(v) : "recebe a qualquer hora"}</span>
                    </p>
                    <div className="flex items-center gap-3">
                      <Toggle
                        checked={v.enabled}
                        onChange={(on) => {
                          const next = { ...v, enabled: on };
                          setShifts({ ...shifts, [sl.id]: next });
                          saveShift(sl.id, next);
                        }}
                        label={v.enabled ? "Turno ligado" : "Sem turno"}
                      />
                      {v.enabled && (
                        <Button variant="secondary" onClick={() => saveShift(sl.id, v)}>
                          {savedShift === sl.id ? (
                            <>
                              <Check size={15} /> Salvo
                            </>
                          ) : (
                            "Salvar turno"
                          )}
                        </Button>
                      )}
                    </div>
                  </div>
                  {v.enabled && (
                    <div className="mt-3">
                      <ShiftEditor value={v} onChange={(nv) => setShifts({ ...shifts, [sl.id]: nv })} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
function TagsTab() {
  const [tags, setTags] = useState<Tag[]>([]);
  const [name, setName] = useState("");
  const [color, setColor] = useState("blue");

  const load = useCallback(() => fetch("/api/sdr/tags").then((r) => r.json()).then(setTags), []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5 p-6">
      <p className="text-sm text-slate-600">
        Etiquetas organizam os leads (ex.: “Pediu orçamento”, “Revendedor”). A IA também aplica estas etiquetas
        sozinha quando fizer sentido.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <Input className="max-w-xs" placeholder="Nome da etiqueta" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="flex gap-1.5">
          {TAG_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              className={`h-8 w-8 rounded-full ${TAG_DOT_CLASSES[c]} ${color === c ? "ring-2 ring-slate-800 ring-offset-2" : ""}`}
              aria-label={c}
            />
          ))}
        </div>
        <Button
          onClick={async () => {
            if (!name.trim()) return;
            await api("/api/sdr/tags", "POST", { name, color });
            setName("");
            load();
          }}
        >
          <Plus size={16} /> Criar
        </Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {tags.length === 0 && <p className="text-sm text-slate-400">Nenhuma etiqueta ainda.</p>}
        {tags.map((t) => (
          <span
            key={t.id}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm font-medium ${
              TAG_COLOR_CLASSES[t.color] || TAG_COLOR_CLASSES.gray
            }`}
          >
            {t.name}
            <button
              onClick={async () => {
                await api(`/api/sdr/tags/${t.id}`, "DELETE");
                load();
              }}
              className="opacity-60 hover:opacity-100"
            >
              <Trash2 size={13} />
            </button>
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function QuickRepliesTab() {
  const [items, setItems] = useState<QuickReply[]>([]);
  const [shortcut, setShortcut] = useState("");
  const [message, setMessage] = useState("");
  const [file, setFile] = useState<{ id: string; name: string } | null>(null);
  const [pickDrive, setPickDrive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => fetch("/api/sdr/quick-replies").then((r) => r.json()).then(setItems), []);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5 p-6">
      <p className="text-sm text-slate-600">
        Mensagens prontas. Na conversa, digite <b>/</b> e o atalho para usar (ex.: <b>/pix</b>). Pode anexar uma foto ou vídeo do Drive: ele vai
        junto com a mensagem.
      </p>
      <div className="grid gap-3 md:grid-cols-[180px_1fr_auto_auto]">
        <Input placeholder="Atalho (ex.: pix)" value={shortcut} onChange={(e) => setShortcut(e.target.value)} />
        <Input placeholder={file ? "Mensagem (opcional)" : "Mensagem"} value={message} onChange={(e) => setMessage(e.target.value)} />
        <Button variant="ghost" onClick={() => setPickDrive(true)}>
          <Paperclip size={16} /> {file ? "Trocar foto/vídeo" : "Foto/vídeo"}
        </Button>
        <Button
          onClick={async () => {
            setError(null);
            if (!shortcut.trim() || (!message.trim() && !file)) return;
            try {
              await api("/api/sdr/quick-replies", "POST", { shortcut, message, driveFileId: file?.id || null });
              setShortcut("");
              setMessage("");
              setFile(null);
              load();
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          <Plus size={16} /> Adicionar
        </Button>
      </div>
      {file && (
        <p className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-sm text-slate-700">
          <Paperclip size={14} /> {file.name}
          <button onClick={() => setFile(null)} className="text-slate-500 hover:text-red-600" title="Tirar o anexo">
            <X size={14} />
          </button>
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
      <DrivePicker open={pickDrive} onClose={() => setPickDrive(false)} onPick={(f) => setFile({ id: f.id, name: f.name })} />
      <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200">
        {items.length === 0 && <EmptyState title="Nenhuma resposta rápida" />}
        {items.map((q) => (
          <div key={q.id} className="flex items-start justify-between gap-4 px-4 py-3">
            <div>
              <p className="font-semibold text-[var(--accent)]">/{q.shortcut}</p>
              {q.message && <p className="whitespace-pre-wrap text-sm text-slate-600">{q.message}</p>}
              {q.mediaFileId && (
                <p className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                  <Paperclip size={12} /> {q.mediaKind === "video" ? "Vídeo" : q.mediaKind === "image" ? "Foto" : "Arquivo"}: {q.mediaName}
                </p>
              )}
            </div>
            <Button
              variant="ghost"
              onClick={async () => {
                await api(`/api/sdr/quick-replies/${q.id}`, "DELETE");
                load();
              }}
            >
              <Trash2 size={15} className="text-red-500" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
export function SettingsScreen() {
  const [tab, setTab] = useState<TabKey>("ia");
  return (
    <Page>
      <PageHeader
        title="Configurações"
        description="Atendimento com IA, recontato, agenda, vendedores, distribuição de leads, etiquetas e respostas rápidas."
      />
      <Card>
        <Tabs<TabKey>
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "ia", label: "Agentes de IA" },
            { key: "acoes", label: "Ações do Agente" },
            { key: "recontato", label: "Recontato" },
            { key: "whatsapp", label: "WhatsApp" },
            { key: "vendedores", label: "Vendedores" },
            { key: "distribuicao", label: "Distribuição" },
            { key: "etiquetas", label: "Etiquetas" },
            { key: "respostas", label: "Respostas rápidas" },
            { key: "api", label: "API" },
          ]}
        />
        {tab === "ia" && <AiTab />}
        {tab === "acoes" && <ActionsTab />}
        {tab === "recontato" && <FollowupTab />}
        {tab === "whatsapp" && <WhatsAppPrefsTab />}
        {tab === "vendedores" && <SellersTab />}
        {tab === "distribuicao" && <RulesTab />}
        {tab === "etiquetas" && <TagsTab />}
        {tab === "respostas" && <QuickRepliesTab />}
        {tab === "api" && <ApiTab />}
      </Card>
    </Page>
  );
}
