import { ImagePlus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { downloadTowedDrawing, type TowedDrawing } from './projectTowedDrawings';
import './ProjectTowedDrawing.css';

interface Props {
  client: SupabaseClient;
  drawing?: TowedDrawing;
  file?: File | null;
  onFile?: (file: File | null) => void;
  disabled?: boolean;
  listError?: boolean;
}

export function ProjectTowedDrawing({ client, drawing, file, onFile, disabled, listError }: Props) {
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
    else if (drawing) {
      void downloadTowedDrawing(client, drawing)
        .then(bytes => show(new Blob([bytes], { type: drawing.path.endsWith('.png') ? 'image/png' : 'image/jpeg' })))
        .catch(() => { if (active) setFailed(true); });
    }
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [client, drawing, file]);

  if (!onFile && !drawing && !listError) return null;
  return (
    <div className="project-catalog-media-editor project-towed-drawing">
      {url && !failed && <img alt="Dessin du remorqué" src={url} onError={() => setFailed(true)} />}
      <div>
        <strong>Dessin pour le plan de remorquage</strong>
        {(failed || (listError && !file)) && <small role="alert">Dessin indisponible. Rechargez la fiche ou choisissez un autre fichier.</small>}
        {onFile && <>
          <small>{file?.name ?? 'Vue de dessus au format PNG ou JPEG, 5 Mo maximum.'}</small>
          <div className="project-catalog-media-actions">
            <label>
              <ImagePlus aria-hidden="true" size={16} />
              {file || drawing ? 'Remplacer le dessin' : 'Ajouter un dessin'}
              <input accept="image/png,image/jpeg" type="file" disabled={disabled}
                onChange={event => {
                  const next = event.target.files?.[0];
                  if (next) onFile(next);
                  event.target.value = '';
                }}
              />
            </label>
            {file && <button type="button" disabled={disabled} onClick={() => onFile(null)}>
              <X aria-hidden="true" size={16} />Annuler le choix
            </button>}
          </div>
        </>}
      </div>
    </div>
  );
}
