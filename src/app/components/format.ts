import type { WeightBalance } from "@/domain/valuation";

export function formatMoney(value: number, currency: string): string {
  const formatted = value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${formatted} ${currency.toUpperCase()}`;
}

export function formatPercent(value: number): string {
  const normalized = Number(value.toFixed(4));
  return `${normalized}%`;
}

export function formatWeightWarning(balance: WeightBalance): string | null {
  if (balance.status === "under") {
    return `Unbalanced: ${formatPercent(balance.sumPercent)} (${formatPercent(balance.differencePercent)} remaining to reach 100%)`;
  }
  if (balance.status === "over") {
    return `Unbalanced: ${formatPercent(balance.sumPercent)} (${formatPercent(balance.differencePercent)} over 100%)`;
  }
  return null;
}

export function parseNumberStrict(raw: string): number {
  const trimmed = raw.trim();
  if (trimmed === "") return Number.NaN;
  return Number(trimmed);
}

export function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  return Number(trimmed);
}

export function formatTimestampUtc(iso: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return `${new Date(parsed).toISOString().slice(0, 16).replace("T", " ")} UTC`;
}
