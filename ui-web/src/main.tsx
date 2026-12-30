import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import "./styles/material3.css";
import "./styles/themes.css";
import "./styles/app.css";
import "./styles/pickers.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
