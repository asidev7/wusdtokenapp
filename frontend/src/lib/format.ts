import {formatUnits, parseUnits} from "viem";

const LOCALE = "fr-FR";

/** Convertit un montant en unités de base en nombre décimal (précision suffisante pour l'affichage). */
export function toNumber(value: bigint, decimals: number): number {
  return Number(formatUnits(value, decimals));
}

/** Montant de jetons : « 1 234,56 » ou « 40 M » en mode compact. */
export function fmtAmount(value: bigint, decimals: number, opts: {compact?: boolean; digits?: number} = {}): string {
  const n = toNumber(value, decimals);
  if (opts.compact && Math.abs(n) >= 100_000) {
    return new Intl.NumberFormat(LOCALE, {notation: "compact", maximumFractionDigits: 1}).format(n);
  }
  return new Intl.NumberFormat(LOCALE, {maximumFractionDigits: opts.digits ?? (Math.abs(n) >= 1000 ? 0 : 2)}).format(n);
}

/** Montant en dollars à 18 décimales : « 12 345,67 $ », ou en mode compact « 500 k $ », « 10 $ ». */
export function fmtUsd(value: bigint, opts: {compact?: boolean} = {}): string {
  const n = toNumber(value, 18);
  const big = n >= 100_000;
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    notation: opts.compact && big ? "compact" : "standard",
    minimumFractionDigits: opts.compact && (big || Number.isInteger(n)) ? 0 : 2,
    maximumFractionDigits: opts.compact ? (big ? 1 : Number.isInteger(n) ? 0 : 2) : 2,
  }).format(n);
}

/** Prix unitaire en dollars (18 décimales), avec au moins trois décimales : « 0,010 $ ». */
export function fmtPrice(value: bigint): string {
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency: "USD",
    currencyDisplay: "narrowSymbol",
    minimumFractionDigits: 3,
    maximumFractionDigits: 6,
  }).format(toNumber(value, 18));
}

/** Points de base en pourcentage : 2000 → « 20 % ». */
export function fmtBps(bps: number | bigint): string {
  return new Intl.NumberFormat(LOCALE, {style: "percent", maximumFractionDigits: 2}).format(Number(bps) / 10_000);
}

export function fmtDate(ts: number | bigint): string {
  return new Intl.DateTimeFormat(LOCALE, {dateStyle: "long", timeStyle: "short"}).format(new Date(Number(ts) * 1000));
}

export function fmtShortDate(ts: number | bigint): string {
  return new Intl.DateTimeFormat(LOCALE, {day: "numeric", month: "short", year: "numeric"}).format(
    new Date(Number(ts) * 1000),
  );
}

/** Durée en secondes : « 30 jours », « 6 mois ». */
export function fmtDuration(seconds: number | bigint): string {
  const s = Number(seconds);
  if (s === 0) return "aucune";
  const days = Math.round(s / 86_400);
  if (days >= 60 && days % 30 === 0) return `${days / 30} mois`;
  if (days >= 1) return `${days} jour${days > 1 ? "s" : ""}`;
  const hours = Math.round(s / 3600);
  return `${hours} heure${hours > 1 ? "s" : ""}`;
}

/** Compte à rebours : « 12 j 04 h 09 min » ou « 04 min 09 s » sous une heure. */
export function fmtCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  if (d > 0) return `${d} j ${pad(h)} h ${pad(m)} min`;
  if (h > 0) return `${h} h ${pad(m)} min ${pad(sec)} s`;
  return `${pad(m)} min ${pad(sec)} s`;
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** Lit une saisie utilisateur (virgule ou point) ; renvoie null si elle n'est pas un montant valide. */
export function parseInput(raw: string, decimals: number): bigint | null {
  const cleaned = raw.replace(/\s/g, "").replace(",", ".");
  if (!/^\d*\.?\d*$/.test(cleaned) || cleaned === "" || cleaned === ".") return null;
  const [, frac = ""] = cleaned.split(".");
  if (frac.length > decimals) return null;
  try {
    return parseUnits(cleaned, decimals);
  } catch {
    return null;
  }
}

/** Valeur pour un champ <input type="datetime-local"> à partir d'un horodatage Unix. */
export function toDateTimeLocal(ts: number): string {
  const d = new Date(ts * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromDateTimeLocal(value: string): number | null {
  const ms = new Date(value).getTime();
  return Number.isNaN(ms) ? null : Math.floor(ms / 1000);
}
