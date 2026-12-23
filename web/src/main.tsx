import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { takeToken } from "./lib/session";

takeToken(); // clear it from the address bar at once

const root = createRoot(document.getElementById("root")!);

if (import.meta.env.DEV && new URLSearchParams(location.search).has("demo")) {
  const { default: Demo } = await import("./demo");
  root.render(<Demo />);
} else {
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
