import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ProjectsWorkspacePreview } from "./ProjectsWorkspacePreview";
import "./projectPreview.css";
import '../../styles/design-system.css';

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ProjectsWorkspacePreview />
  </StrictMode>,
);
