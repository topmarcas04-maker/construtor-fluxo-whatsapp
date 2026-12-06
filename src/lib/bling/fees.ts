import type { CardMachine } from "@/lib/simulador/common";

export type PayType = "CREDITO" | "DEBITO" | "PIX" | "DINHEIRO" | "BOLETO" | "OUTRO";

export const PAY_LABEL: Record<PayType, string> = {
  CREDITO: "Cartão de crédito",
  DEBITO: "Cartão de débito",
  PIX: "Pix",
  DINHEIRO: "Dinheiro",
  BOLETO: "Boleto",
  OUTRO: "Outro",
};

/** Tipo de pagamento a partir do código do Bling (tipoPagamento) ou do nome da forma */
export function payTypeOf(tipo: number | null | undefined, name: string | null | undefined): PayType {
  const n = (name || "").toLowerCase();
  if (tipo === 3 || /cr[eé]dito|parcelad/.test(n)) return "CREDITO";
  if (tipo === 4 || /d[eé]bito/.test(n)) return "DEBITO";
  if (tipo === 17 || /pix/.test(n)) return "PIX";
  if (tipo === 1 || /dinheiro|esp[eé]cie/.test(n)) return "DINHEIRO";
  if (tipo === 15 || /boleto/.test(n)) return "BOLETO";
  if (/cart[aã]o/.test(n)) return "CREDITO";
  return "OUTRO";
}

/** Taxa da maquininha em R$ */
export function cardFee(total: number, type: PayType, installments: number, machine: CardMachine | null | undefined) {
  if (!machine) return 0;
  let rate: number | null = null;
  if (type === "DEBITO") rate = machine.debitRate;
  else if (type === "CREDITO") {
    const i = Math.min(Math.max(1, installments), machine.rates.length) - 1;
    rate = machine.rates[i] ?? null;
  }
  return rate ? Math.round(total * rate) / 100 : 0;
}

export interface PayPart {
  type: PayType;
  amount: number;
  installments: number;
}

/** Normaliza as partes de um pagamento dividido (ex.: Pix + cartão). */
export function cleanParts(raw: unknown, total: number): { error: string } | { parts: PayPart[] } {
  if (!Array.isArray(raw) || !raw.length) return { error: "Informe ao menos uma forma de pagamento" };
  if (raw.length > 5) return { error: "No máximo 5 formas de pagamento" };
  const parts: PayPart[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const type = String(r.type) as PayType;
    if (!(type in PAY_LABEL)) return { error: "Forma de pagamento inválida" };
    const amount = Math.round(Number(r.amount) * 100) / 100;
    if (!Number.isFinite(amount) || amount <= 0) return { error: "Valor de pagamento inválido" };
    const installments = type === "CREDITO" ? Math.min(24, Math.max(1, Math.round(Number(r.installments) || 1))) : 1;
    parts.push({ type, amount, installments });
  }
  const sum = parts.reduce((a, b) => a + b.amount, 0);
  if (Math.abs(sum - total) > 0.05) return { error: `A soma dos pagamentos (R$ ${sum.toFixed(2).replace(".", ",")}) precisa ser igual ao valor da venda (R$ ${total.toFixed(2).replace(".", ",")})` };
  return { parts };
}

/** Forma principal (maior valor) para filtros e resumo */
export function mainPart(parts: PayPart[]): PayPart | null {
  return parts.length ? [...parts].sort((a, b) => b.amount - a.amount)[0] : null;
}

export function partsFee(parts: PayPart[], machine: CardMachine | null | undefined) {
  return Math.round(parts.reduce((a, p) => a + cardFee(p.amount, p.type, p.installments, machine), 0) * 100) / 100;
}
