import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { startCloud } from "./lib/cloud";
import { setupPWA } from "./pwa";
import "./styles.css";

setupPWA();
void startCloud();
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
