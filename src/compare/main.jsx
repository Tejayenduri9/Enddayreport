import React from "react";
import ReactDOM from "react-dom/client";
import CompareApp from "./CompareApp";
import ErrorBoundary from "../ErrorBoundary.jsx";
import { applyThemeToDom } from "../themeUtils.js";

// EndDay Reports platform colours (not tied to any one restaurant).
applyThemeToDom({ primary: [22, 52, 84], secondary: [201, 138, 22], accent: [255, 207, 110] });

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <CompareApp />
    </ErrorBoundary>
  </React.StrictMode>
);
