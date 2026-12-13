import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import "./index.css";

import App from "./App";
import { AuthorizationProvider } from "./context/AuthorizationContext";
import ErrorBoundary from "./components/shared/ErrorBoundary";
import UpdatePrompt from "./components/shared/UpdatePrompt";
import InfoTipLayer from "./components/infoTips/InfoTipLayer";
import SaveToast from "./components/shared/SaveToast";
import { setDeleteCheck, watchSavePresses } from "./utils/saveFeedback";
import { allowDelete, watchOwnerForDeleteGuard } from "./utils/deleteGuard";
import { watchChecklists } from "./components/shared/checklistReader";

watchSavePresses();
watchChecklists();
setDeleteCheck(allowDelete);
watchOwnerForDeleteGuard();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <AuthorizationProvider>
          <App />
          <UpdatePrompt />
          <InfoTipLayer />
          <SaveToast />
        </AuthorizationProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>
);