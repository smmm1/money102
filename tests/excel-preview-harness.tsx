import { createRoot } from "react-dom/client";
import ExcelPreview from "../src/ExcelPreview";
import "../src/index.css";

async function mountPreview() {
  const response = await fetch("/sample-files/16-sales-register.xlsx");
  if (!response.ok) throw new Error("Unable to fetch sample workbook for browser test");
  const workbookBlob = await response.blob();
  const ExcelJS = (await import("exceljs-hardened")).default;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await workbookBlob.arrayBuffer());
  const firstSheet = workbook.worksheets[0];
  for (let row = 1; row <= 620; row += 1) {
    for (let column = 1; column <= 45; column += 1) {
      const cell = firstSheet.getCell(row, column);
      if (cell.value == null) cell.value = `R${row}C${column}`;
    }
  }
  for (let column = 1; column <= 45; column += 1) firstSheet.getCell(200, column).value = null;
  firstSheet.getCell(621, 45).value = "SPARSE_AS_621";
  const expandedBlob = new Blob([await workbook.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const revokedSource = URL.createObjectURL(expandedBlob);
  URL.revokeObjectURL(revokedSource);
  createRoot(document.getElementById("root")!).render(
    <div style={{ padding: 16 }}>
      <h1>Browser XLSX preview verification</h1>
      <ExcelPreview src={revokedSource} file={expandedBlob} />
    </div>,
  );
}

void mountPreview().catch((error: unknown) => {
  const root = document.getElementById("root");
  if (root) root.textContent = error instanceof Error ? error.message : "Unable to mount Excel preview";
  throw error;
});
