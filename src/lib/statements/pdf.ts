export interface StatementPdfRow {
  createdAt: string;
  reference: string;
  type: string;
  status: string;
  amountKobo: string;
  balanceAfterKobo: string;
}

export interface StatementPdfInput {
  fromDate: string;
  toDate: string;
  openingBalanceKobo: string;
  closingBalanceKobo: string;
  rows: StatementPdfRow[];
}

function pdfText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function makePageContent(lines: string[]): string {
  const commands = ["BT", "/F1 9 Tf", "48 750 Td"];
  for (const [index, line] of lines.entries()) {
    if (index > 0) commands.push("0 -13 Td");
    commands.push(`(${pdfText(line)}) Tj`);
  }
  commands.push("ET");
  return commands.join("\n");
}

export function createStatementPdf(input: StatementPdfInput): Uint8Array {
  const lines = [
    "PaySplit account statement",
    `Period: ${input.fromDate} to ${input.toDate}`,
    `Opening balance: ${input.openingBalanceKobo} kobo`,
    `Closing balance: ${input.closingBalanceKobo} kobo`,
    "",
    "Date | Reference | Type | Status | Amount (kobo) | Balance (kobo)",
    ...input.rows.map((row) =>
      `${row.createdAt} | ${row.reference} | ${row.type} | ${row.status} | ${row.amountKobo} | ${row.balanceAfterKobo}`,
    ),
  ];
  const linesPerPage = 54;
  const pages = Array.from({ length: Math.max(1, Math.ceil(lines.length / linesPerPage)) }, (_, index) =>
    lines.slice(index * linesPerPage, (index + 1) * linesPerPage),
  );
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${4 + index * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];

  for (const [index, page] of pages.entries()) {
    const pageId = 4 + index * 2;
    const contentId = pageId + 1;
    const content = makePageContent(page);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`);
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
  for (const offset of offsets.slice(1)) chunks.push(`${String(offset).padStart(10, "0")} 00000 n \n`);
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return Buffer.from(chunks.join(""), "ascii");
}
