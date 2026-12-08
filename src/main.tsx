import React from "react"
import ReactDOM from "react-dom/client"
import App from "./App"
import "./index.css"
import { Toaster } from "sonner"

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
    <Toaster position="bottom-center" duration={3000} closeButton theme="system" toastOptions={{ className: "backupmilky-toast" }} />
  </React.StrictMode>,
)
