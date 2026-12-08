import { createRoot } from "react-dom/client";
import ExcelPreview from "../src/ExcelPreview";
import "../src/index.css";

async function mountPreview() {
  const response = await fetch("/sample-files/16-sales-register.xlsx");
  if (!response.ok) throw new Error("Unable to fetch sample workbook for browser test");
  const source = URL.createObjectURL(await response.blob());
  window.addEventListener("beforeunload", () => URL.revokeObjectURL(source), { once: true });
  createRoot(document.getElementById("root")!).render(
    <div style={{ padding: 16 }}>
      <h1>Browser XLSX preview verification</h1>
      <ExcelPreview src={source} />
    </div>,
  );
}

void mountPreview().catch((error: unknown) => {
  const root = document.getElementById("root");
  if (root) root.textContent = error instanceof Error ? error.message : "Unable to mount Excel preview";
  throw error;
});
