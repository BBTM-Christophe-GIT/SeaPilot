import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ProjectPreview } from './ProjectPreview';
import './projectPreview.css';
import '../../../styles/design-system.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode><ProjectPreview /></StrictMode>,
);
