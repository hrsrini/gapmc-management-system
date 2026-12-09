import { createRoot } from "react-dom/client";
import { installTimezoneFetchHeader } from "./lib/install-timezone-header";
import App from "./App";
import "./index.css";

installTimezoneFetchHeader();

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}

createRoot(document.getElementById("root")!).render(<App />);
