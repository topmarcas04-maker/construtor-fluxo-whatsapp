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
