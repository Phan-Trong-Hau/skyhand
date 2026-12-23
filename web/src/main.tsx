import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { takeToken } from "./lib/session";

takeToken(); // clear it from the address bar at once

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
