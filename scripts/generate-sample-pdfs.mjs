import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/sample-files");

function pdfEscape(value) {
  return String(value).replace(/\\\\/g, "\\\\\\\\").replace(/\\(/g, "\\\\(").replace(/\\)/g, "\\\\)");
}
function makePdf(title, subtitle, lines) {
  const pages = [];
  let page = [];
  for (const line of lines) {
    const text = String(line);
    const chunks = text.match(/.{1,92}(?:\\s|$)/g) || [text];
    for (const chunk of chunks) {
      if (page.length >= 47) { pages.push(page); page = []; }
      page.push(chunk.trimEnd());
    }
  }
  if (page.length) pages.push(page);
  const objects = [];
  const add = (body) => { objects.push(body); return objects.length; };
  const catalogId = add("");
  const pagesId = add("");
  const fontId = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const pageIds = [];
  for (let p = 0; p < pages.length; p++) {
    const commands = [
      "BT /F1 16 Tf 48 798 Td (" + pdfEscape(title) + ") Tj",
      "/F1 9 Tf 0 -22 Td (" + pdfEscape(subtitle) + ") Tj",
      "/F1 9 Tf 0 -28 Td (" + pdfEscape("DEMO DATA - NOT AN OFFICIAL TAX FORM") + ") Tj",
    ];
    for (const line of pages[p]) commands.push("0 -14 Td (" + pdfEscape(line) + ") Tj");
    commands.push("ET");
    const stream = commands.join("\n");
    const contentId = add("<< /Length " + Buffer.byteLength(stream, "latin1") + " >>\nstream\n" + stream + "\nendstream");
    const pageId = add("<< /Type /Page /Parent " + pagesId + " 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 " + fontId + " 0 R >> >> /Contents " + contentId + " 0 R >>");
    pageIds.push(pageId);
  }
  objects[catalogId - 1] = "<< /Type /Catalog /Pages " + pagesId + " 0 R >>";
  objects[pagesId - 1] = "<< /Type /Pages /Kids [" + pageIds.map((id) => id + " 0 R").join(" ") + "] /Count " + pageIds.length + " >>";
  let output = "%PDF-1.4\n% Backupmilky accounting demo\n";
  const offsets = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(output, "latin1"));
    output += (i + 1) + " 0 obj\n" + objects[i] + "\nendobj\n";
  }
  const xref = Buffer.byteLength(output, "latin1");
  output += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
  for (const offset of offsets.slice(1)) output += String(offset).padStart(10, "0") + " 00000 n \n";
  output += "trailer\n<< /Size " + (objects.length + 1) + " /Root " + catalogId + " 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return Buffer.from(output, "latin1");
}

const sales = [
  "Business: NORTHSTAR TRADING CO., LTD. (FICTIONAL)", "Tax ID: 0105567999999 (FICTIONAL)",
  "Tax period: November 2026 | Branch: Head office (demo)", "",
  "SALES TAX REGISTER - SAMPLE DETAIL",
  "No. | Date | Customer reference | Net amount | VAT 7% | Gross amount",
  "SAL-001 | 02-Nov-2026 | CUS-001 | 18,500.00 | 1,295.00 | 19,795.00",
  "SAL-002 | 03-Nov-2026 | CUS-002 | 32,500.00 | 2,275.00 | 34,775.00",
  "SAL-003 | 04-Nov-2026 | CUS-003 | 12,000.00 | 840.00 | 12,840.00",
  "SAL-004 | 06-Nov-2026 | CUS-004 | 27,500.00 | 1,925.00 | 29,425.00",
  "SAL-005 | 08-Nov-2026 | CUS-005 | 9,800.00 | 686.00 | 10,486.00",
  "SAL-006 | 10-Nov-2026 | CUS-006 | 41,500.00 | 2,905.00 | 44,405.00",
  "SAL-007 | 12-Nov-2026 | CUS-007 | 6,500.00 | 455.00 | 6,955.00",
  "SAL-008 | 14-Nov-2026 | CUS-008 | 36,000.00 | 2,520.00 | 38,520.00",
  "SAL-009 | 16-Nov-2026 | CUS-009 | 22,500.00 | 1,575.00 | 24,075.00",
  "SAL-010 | 18-Nov-2026 | CUS-010 | 48,000.00 | 3,360.00 | 51,360.00",
  "SAL-011 | 20-Nov-2026 | CUS-011 | 14,500.00 | 1,015.00 | 15,515.00",
  "SAL-012 | 22-Nov-2026 | CUS-012 | 52,000.00 | 3,640.00 | 55,640.00",
  "SAL-013 | 24-Nov-2026 | CUS-013 | 16,800.00 | 1,176.00 | 17,976.00",
  "SAL-014 | 26-Nov-2026 | CUS-014 | 39,000.00 | 2,730.00 | 41,730.00",
  "SAL-015 | 27-Nov-2026 | CUS-015 | 8,500.00 | 595.00 | 9,095.00",
  "SAL-016 | 28-Nov-2026 | CUS-016 | 28,000.00 | 1,960.00 | 29,960.00",
  "SAL-017 | 29-Nov-2026 | CUS-017 | 19,500.00 | 1,365.00 | 20,865.00",
  "SAL-018 | 30-Nov-2026 | CUS-018 | 40,000.00 | 2,800.00 | 42,800.00",
  "", "Control totals: Net taxable sales 485,000.00 | Output VAT 33,950.00",
  "Exempt sales shown separately: 12,000.00 | No VAT charged on exempt line.",
  "Review: verify invoice sequence, customer tax details, cancellations and credit notes.",
  "All names, tax IDs and amounts are synthetic fixtures for software testing only.",
];
const vat = [
  "Business: NORTHSTAR TRADING CO., LTD. (FICTIONAL)", "Tax ID: 0105567999999 (FICTIONAL)",
  "Tax period: November 2026 | Reference: DEMO-PP30-2026-11", "",
  "VAT RETURN SUPPORTING SCHEDULE - NOT AN OFFICIAL PP.30 FORM",
  "A. OUTPUT TAX SUMMARY",
  "Taxable domestic sales at 7%: 485,000.00",
  "Output VAT at 7%: 33,950.00",
  "Zero-rated sales: 0.00 | VAT: 0.00",
  "Exempt sales: 12,000.00 | VAT: 0.00",
  "", "B. INPUT TAX SUMMARY",
  "Input invoices reviewed and accepted in this demo: 12",
  "Reviewed taxable purchases: 125,350.00",
  "Input VAT reviewed: 8,777.50",
  "Input invoices pending review: 2",
  "Pending taxable amount: 22,200.00 | Pending VAT: 1,554.00",
  "Pending invoices are excluded from the demo credit calculation.",
  "", "C. ILLUSTRATIVE NET VAT CALCULATION",
  "Output VAT: 33,950.00",
  "Less reviewed input VAT: 8,777.50",
  "Illustrative difference: 25,172.50",
  "", "D. DOCUMENT CONTROL",
  "Required support: sales tax register, purchase tax register, credit notes,",
  "debit notes, bank payment evidence, prior-period credit records if applicable,",
  "and review/approval evidence.",
  "", "E. EXCEPTIONS TO RESOLVE",
  "PUR-2026-004: obtain and inspect original tax invoice.",
  "PUR-2026-008: verify purchaser/service recipient details.",
  "Bank credit on 10-Nov: identify remitter and related sales invoice.",
  "Bank charge on 17-Nov: obtain bank advice and post accounting entry.",
  "", "This synthetic schedule is for preview, search and folder tests only.",
  "It is not an official Revenue Department form, tax advice or filing amount.",
  "Always verify current rules, original evidence and calculations before filing.",
];
await writeFile(path.join(root, "01-project-brief.pdf"), makePdf("Sales Register - November 2026", "DEMO-TH-2026-11 | Synthetic accounting archive sample", sales));
await writeFile(path.join(root, "02-meeting-summary.pdf"), makePdf("VAT Return Supporting Schedule", "DEMO-TH-2026-11 | Supporting information for PP.30 workflow testing", vat));
console.log("Generated two detailed multi-page PDF accounting fixtures.");
