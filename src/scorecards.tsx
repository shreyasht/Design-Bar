import React from "react";
import ReactDOM from "react-dom/client";
import "./styles.css";
import { ScorecardsPage } from "./pages/ScorecardsPage";

// The page a phone opens (server/phone-review.mjs): scorecards to read, and nothing else of the app.
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ScorecardsPage />
  </React.StrictMode>,
);
