export interface StatementPdfRow {
  createdAt: string;
  reference: string;
  type: string;
  status: string;
  amountKobo: string | number | bigint;
  balanceAfterKobo: string | number | bigint;
}

export interface StatementPdfInput {
  fromDate: string;
  toDate: string;
  openingBalanceKobo: string | number | bigint;
  closingBalanceKobo: string | number | bigint;
  rows: StatementPdfRow[];
}

function formatNgnAmount(koboValue: string | number | bigint, includePrefix = false): string {
  const raw = typeof koboValue === "bigint" ? koboValue.toString() : String(koboValue).trim();
  const normalized = raw.replace(/,/g, "");

  const negative = normalized.startsWith("-");
  const digitsOnly = normalized.replace(/[^0-9]/g, "") || "0";
  const padded = digitsOnly.padStart(3, "0");
  const wholePart = padded.slice(0, -2);
  const fractionPart = padded.slice(-2);

  const formattedWhole = Number(wholePart).toLocaleString("en-US");
  const sign = negative ? "-" : "";
  const prefix = includePrefix ? "NGN " : "";
  return `${sign}${prefix}${formattedWhole}.${fractionPart}`;
}

function pdfText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function padCell(value: string, width: number, align: "left" | "right" = "left"): string {
  const trimmed = value.length > width ? `${value.slice(0, Math.max(0, width - 1))}~` : value;
  return align === "right" ? trimmed.padStart(width, " ") : trimmed.padEnd(width, " ");
}

interface PdfLine {
  text: string;
  font: "F1" | "F2";
  size: number;
  leading: number;
}

function makePageContent(lines: PdfLine[]): string {
  const commands = ["BT", "40 752 Td"];
  let currentFont: "F1" | "F2" | null = null;
  let currentSize: number | null = null;

  for (const [index, line] of lines.entries()) {
    if (index > 0) commands.push(`0 -${line.leading} Td`);
    if (line.font !== currentFont || line.size !== currentSize) {
      commands.push(`/${line.font} ${line.size} Tf`);
      currentFont = line.font;
      currentSize = line.size;
    }
    commands.push(`(${pdfText(line.text)}) Tj`);
  }

  commands.push("ET");
  return commands.join("\n");
}

function formatTableRow(cells: {
  date: string;
  reference: string;
  type: string;
  status: string;
  amount: string;
  balance: string;
}): string {
  return [
    padCell(cells.date, 12, "left"),
    padCell(cells.reference, 22, "left"),
    padCell(cells.type, 10, "left"),
    padCell(cells.status, 10, "left"),
    padCell(cells.amount, 19, "right"),
    padCell(cells.balance, 19, "right"),
  ].join(" ");
}

export function createStatementPdf(input: StatementPdfInput): Uint8Array {
  const headerLines: PdfLine[] = [
    { text: "PaySplit Account Statement", font: "F1", size: 14, leading: 18 },
    { text: `Period: ${input.fromDate} to ${input.toDate}`, font: "F1", size: 9, leading: 14 },
    {
      text: `Opening Balance: ${formatNgnAmount(input.openingBalanceKobo, true)}   |   Closing Balance: ${formatNgnAmount(input.closingBalanceKobo, true)}`,
      font: "F1",
      size: 9,
      leading: 18,
    },
    {
      text: formatTableRow({
        date: "Date",
        reference: "Reference",
        type: "Type",
        status: "Status",
        amount: "Amount (NGN)",
        balance: "Balance (NGN)",
      }),
      font: "F2",
      size: 7.5,
      leading: 12,
    },
    {
      text: "-".repeat(97),
      font: "F2",
      size: 7.5,
      leading: 12,
    },
  ];

  const rowLines: PdfLine[] = input.rows.map((row) => ({
    text: formatTableRow({
      date: row.createdAt,
      reference: row.reference,
      type: row.type,
      status: row.status,
      amount: formatNgnAmount(row.amountKobo, false),
      balance: formatNgnAmount(row.balanceAfterKobo, false),
    }),
    font: "F2",
    size: 7.5,
    leading: 12,
  }));

  const allLines: PdfLine[] = [...headerLines, ...rowLines];
  const linesPerPage = 56;
  const pageCount = Math.max(1, Math.ceil(allLines.length / linesPerPage));

  const pages = Array.from({ length: pageCount }, (_, index) => {
    const slice = allLines.slice(index * linesPerPage, (index + 1) * linesPerPage);
    return index > 0 ? [...headerLines.slice(3), ...slice] : slice;
  });

  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${5 + index * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
  ];

  for (const [index, page] of pages.entries()) {
    const pageId = 5 + index * 2;
    const contentId = pageId + 1;
    const content = makePageContent(page);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    objects.push(`<< /Length ${Buffer.byteLength(content, "ascii")} >>\nstream\n${content}\nendstream`);
  }

  const chunks = ["%PDF-1.4\n"];
  const offsets = [0];
  let length = Buffer.byteLength(chunks[0], "ascii");

  for (const [index, object] of objects.entries()) {
    offsets.push(length);
    const chunk = `${index + 1} 0 obj\n${object}\nendobj\n`;
    chunks.push(chunk);
    length += Buffer.byteLength(chunk, "ascii");
  }

  const xrefOffset = length;
  chunks.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets.slice(1)) {
    chunks.push(`${String(offset).padStart(10, "0")} 00000 n \n`);
  }
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return Buffer.from(chunks.join(""), "ascii");
}