import { apiUser, badRequest } from "@/app/api/_utils";
import { createAdminClient } from "@/lib/supabase/admin";
import { createStatementPdf } from "@/lib/statements/pdf";

type StatementRow = {
  created_at: string;
  reference: string;
  type: string;
  status: string;
  amount_kobo: string | number;
  net_change_kobo: string | number;
  balance_after_kobo: string | number;
  provider: string | null;
  provider_reference: string | null;
};

function parseDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? null : parsed;
}

function csvCell(value: string | number | null, untrustedText = true): string {
  let text = value === null ? "" : String(value);
  if (untrustedText && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function asMinorUnits(value: unknown): string {
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  if (typeof value === "string" && /^-?\d+$/.test(value)) return value;
  throw new Error("Statement service returned an invalid integer amount.");
}

function safeStatement(data: unknown): { opening: string; closing: string; rows: StatementRow[] } {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Statement service returned invalid data.");
  const value = data as Record<string, unknown>;
  if (!Array.isArray(value.entries)) throw new Error("Statement service returned invalid entries.");
  const rows = value.entries.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("Statement service returned an invalid row.");
    const row = entry as Record<string, unknown>;
    if (typeof row.created_at !== "string" || typeof row.reference !== "string"
      || typeof row.type !== "string" || typeof row.status !== "string") {
      throw new Error("Statement service returned an incomplete row.");
    }
    return {
      created_at: row.created_at,
      reference: row.reference,
      type: row.type,
      status: row.status,
      amount_kobo: row.amount_kobo as string | number,
      net_change_kobo: row.net_change_kobo as string | number,
      balance_after_kobo: row.balance_after_kobo as string | number,
      provider: typeof row.provider === "string" ? row.provider : null,
      provider_reference: typeof row.provider_reference === "string" ? row.provider_reference : null,
    };
  });
  return {
    opening: asMinorUnits(value.opening_balance_kobo),
    closing: asMinorUnits(value.closing_balance_kobo),
    rows,
  };
}

export async function GET(request: Request) {
  const auth = await apiUser();
  if ("response" in auth) return auth.response;
  const url = new URL(request.url);
  const format = url.searchParams.get("format");
  if (format !== "csv" && format !== "pdf") return badRequest("Choose csv or pdf as the statement format.");

  const fromValue = url.searchParams.get("from");
  const toValue = url.searchParams.get("to");
  const today = new Date();
  const defaultTo = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const defaultFrom = new Date(defaultTo);
  defaultFrom.setUTCDate(defaultFrom.getUTCDate() - 29);
  const parsedFrom = fromValue ? parseDate(fromValue) : null;
  const parsedTo = toValue ? parseDate(toValue) : null;
  if ((fromValue && !parsedFrom) || (toValue && !parsedTo)) return badRequest("Provide valid dates in YYYY-MM-DD format.");
  const to = parsedTo || defaultTo;
  const from = parsedFrom || (parsedTo ? new Date(to.getTime() - 365 * 86_400_000) : defaultFrom);
  if (from > to) return badRequest("The statement start date must not be after its end date.");
  const spanDays = (to.getTime() - from.getTime()) / 86_400_000;
  if (spanDays > 365) return badRequest("Statement date ranges cannot exceed 366 days.");
  const endExclusive = new Date(to);
  endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("get_user_ledger_statement", {
    p_user_id: auth.user.id,
    p_from: from.toISOString(),
    p_to: endExclusive.toISOString(),
  });
  if (error) return badRequest("Could not build your ledger statement.", 500);

  let statement: ReturnType<typeof safeStatement>;
  try {
    statement = safeStatement(data);
  } catch {
    return badRequest("Ledger statement data was incomplete.", 500);
  }
  if (format === "csv") {
    const lines = [
      ["Date", "Reference", "Type", "Status", "Amount (kobo)", "Net change (kobo)", "Running balance (kobo)", "Provider", "Provider reference"].map((cell) => csvCell(cell)).join(","),
      ...statement.rows.map((row) => [
        csvCell(row.created_at),
        csvCell(row.reference),
        csvCell(row.type),
        csvCell(row.status),
        csvCell(asMinorUnits(row.amount_kobo), false),
        csvCell(asMinorUnits(row.net_change_kobo), false),
        csvCell(asMinorUnits(row.balance_after_kobo), false),
        csvCell(row.provider),
        csvCell(row.provider_reference),
      ].join(",")),
    ];
    const csv = [
      `Opening balance (kobo),${csvCell(statement.opening, false)}`,
      `Closing balance (kobo),${csvCell(statement.closing, false)}`,
      "",
      ...lines,
    ].join("\r\n");
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="paysplit-statement-${from.toISOString().slice(0, 10)}-${to.toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (statement.rows.length > 5000) return badRequest("PDF statements are limited to 5,000 transactions. Export CSV for this date range.");
  const pdf = createStatementPdf({
    fromDate: from.toISOString().slice(0, 10),
    toDate: to.toISOString().slice(0, 10),
    openingBalanceKobo: statement.opening,
    closingBalanceKobo: statement.closing,
    rows: statement.rows.map((row) => ({
      createdAt: row.created_at,
      reference: row.reference,
      type: row.type,
      status: row.status,
      amountKobo: asMinorUnits(row.amount_kobo),
      balanceAfterKobo: asMinorUnits(row.balance_after_kobo),
    })),
  });
  const pdfBuffer = new ArrayBuffer(pdf.byteLength);
  new Uint8Array(pdfBuffer).set(pdf);
  return new Response(pdfBuffer, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="paysplit-statement-${from.toISOString().slice(0, 10)}-${to.toISOString().slice(0, 10)}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
