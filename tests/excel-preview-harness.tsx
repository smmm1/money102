import { createRoot } from "react-dom/client";
import ExcelPreview from "../src/ExcelPreview";
import "../src/index.css";

createRoot(document.getElementById("root")!).render(
  <div style={{ padding: 16 }}>
    <h1>Browser XLSX preview verification</h1>
    <ExcelPreview src="/sample-files/16-sales-register.xlsx" />
  </div>,
);
