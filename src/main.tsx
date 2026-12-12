import React from "react"
import ReactDOM from "react-dom/client"
import App from "./App"
import "./index.css"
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
