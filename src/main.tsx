import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/globals.css";
import { App } from "./App";
import { useUI } from "./store/ui";
import { useWorkspace } from "./store/workspace";

// Dev-only automation hook used for visual verification during development.
if (import.meta.env.DEV) {
  (window as unknown as { __ORBIT__: unknown }).__ORBIT__ = { ui: useUI, workspace: useWorkspace };
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
