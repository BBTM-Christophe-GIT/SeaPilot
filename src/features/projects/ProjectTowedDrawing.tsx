import { ImagePlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { downloadTowedDrawing, type TowedDrawing } from './projectTowedDrawings';
import './ProjectTowedDrawing.css';

type View = 'plan' | 'profile';
export type DrawingFiles = Partial<Record<View, File>>;

interface Props {
  client: SupabaseClient;
  drawing?: TowedDrawing;
  files?: DrawingFiles;
  onFile?: (view: View, file?: File) => void;
  disabled?: boolean;
  listError?: boolean;
}

export function ProjectTowedDrawing(props: Props) {
  const { drawing, onFile, listError } = props;
  if (!onFile && !drawing && !listError) return null;
  return (
    <section className="project-towed-drawings" aria-label="Dessins pour le plan de remorquage">
      <strong>Dessins pour le plan de remorquage</strong>
      {onFile && <small>PNG ou JPEG, 5 Mo par vue. Pour l’échelle, recadrez chaque dessin au plus près de la coque.</small>}
      {listError && <small role="alert">Dessins enregistrés indisponibles. Rechargez la fiche pour les consulter.</small>}
      <div className="project-towed-views">
        <DrawingView {...props} view="plan" />
        <DrawingView {...props} view="profile" />
      </div>
    </section>
  );
}

function DrawingView({ client, drawing, files, onFile, disabled, view }: Props & { view: View }) {
  const title = view === 'plan' ? 'Vue en plan' : 'Vue de profil';
  const path = view === 'plan' ? drawing?.path : drawing?.profilePath;
  const file = files?.[view];
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    function show(blob: Blob) {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }
    setUrl('');
    setFailed(false);
    if (file) show(file);
    else if (drawing && path) {
      void downloadTowedDrawing(client, drawing, view)
        .then(bytes => show(new Blob([bytes], { type: path.endsWith('.png') ? 'image/png' : 'image/jpeg' })))
        .catch(() => { if (active) setFailed(true); });
    }
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [client, drawing, file, path, view]);

  if (!onFile && !path) return null;
  return (
    <div className="project-towed-drawing" role="group" aria-label={title}>
      <strong>{title}</strong>
      {url && !failed && <img alt={title + ' du remorqué'} src={url} onError={() => setFailed(true)} />}
      {failed && <small role="alert">Dessin indisponible. Rechargez la fiche ou choisissez un autre fichier.</small>}
      {file && <small>{file.name}</small>}
      {onFile && <div className="project-catalog-media-actions">
        <label className="sp-button sp-button--secondary">
          <ImagePlus aria-hidden="true" size={16} />
          {file || path ? 'Remplacer' : 'Ajouter'} la {title.toLowerCase()}
          <input accept="image/png,image/jpeg" type="file" disabled={disabled}
            onChange={event => {
              const next = event.currentTarget.files?.[0];
              if (next) onFile(view, next);
              event.currentTarget.value = '';
            }}
          />
        </label>
        {file && <button type="button" className="sp-button sp-button--secondary" disabled={disabled}
          aria-label={'Annuler le choix · ' + title} onClick={() => onFile(view)}>
          <X aria-hidden="true" size={16} />Annuler le choix
        </button>}
      </div>}
    </div>
  );
}
