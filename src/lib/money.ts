export type MinorUnits = number | string | bigint;

function asMinorUnits(value: MinorUnits): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new Error("Money amounts must be safe integer minor units.");
    return BigInt(value);
  }
  if (!/^-?\d+$/.test(value)) throw new Error("Money amounts must be integer minor units.");
  return BigInt(value);
}

export function formatNaira(kobo: MinorUnits): string {
  const amount = asMinorUnits(kobo);
  if (amount < BigInt(0)) throw new Error("Money amounts cannot be negative.");
  const whole = amount / BigInt(100);
  const cents = String(amount % BigInt(100)).padStart(2, "0");
  const currencyParts = new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).formatToParts(BigInt(0));
  const integerIndex = currencyParts.findIndex((part) => part.type === "integer");
  const fractionIndex = currencyParts.findIndex((part) => part.type === "fraction");
  const prefix = currencyParts.slice(0, integerIndex).map((part) => part.value).join("");
  const suffix = currencyParts.slice(fractionIndex + 1).map((part) => part.value).join("");
  const decimal = currencyParts.find((part) => part.type === "decimal")?.value || ".";
  const formattedWhole = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(whole);
  return `${prefix}${formattedWhole}${decimal}${cents}${suffix}`;
}

export function koboToNairaInput(kobo: MinorUnits): string {
  const amount = asMinorUnits(kobo);
  if (amount < BigInt(0)) throw new Error("Money amounts cannot be negative.");
  return `${amount / BigInt(100)}.${String(amount % BigInt(100)).padStart(2, "0")}`;
}

export function nairaToKobo(value: string | number): number {
  const amount = String(value).trim();
  const match = amount.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error("Enter a valid amount with no more than two decimal places.");
  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] || "").padEnd(2, "0") || "0");
  const kobo = whole * BigInt(100) + fraction;
  if (kobo > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount is too large.");
  return Number(kobo);
}