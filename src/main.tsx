import React from "react"
import ReactDOM from "react-dom/client"
import App from "./App"
import "./index.css"
import "./papra-workspace.css"
import "./papra-reference-fidelity.css"
import "./web-polish.css"
import "./redesign.css"
import WebPolish from "./WebPolish"

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <>
      <WebPolish />
      <App />
    </>
  </React.StrictMode>,
)
