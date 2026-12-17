import { Download, ImagePlus, Ship, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { downloadTowedDrawing, type TowedDrawing } from './projectTowedDrawings';
import { resolveProjectCatalogImageUrl } from './projectCatalogMedia';
import type { ProjectTowedAssetRecord } from './projectQueries';
import { schematicUrl, type TowedShape } from './towedSchematic';
import './ProjectTowedDrawing.css';

type View = 'plan' | 'profile';
export type DrawingFiles = Partial<Record<View, File>>;

interface Props {
  client: SupabaseClient;
  name: string;
  drawing?: TowedDrawing;
  automatic?: TowedShape;
  files?: DrawingFiles;
  onFile?: (view: View, file?: File) => void;
  disabled?: boolean;
  status: 'loading' | 'ready' | 'error';
}

export function ProjectTowedDrawing(props: Props) {
  const { drawing, files, automatic, onFile, status } = props;
  const missingView = (!drawing?.path && !files?.plan) || (!drawing?.profilePath && !files?.profile);
  return (
    <section className="project-towed-drawings" aria-label="Dessins pour le plan de remorquage">
      <strong>Dessins pour le plan de remorquage</strong>
      {onFile && <small>PNG ou JPEG, 5 Mo par vue. Pour l’échelle, recadrez chaque dessin au plus près de la coque.</small>}
      {status === 'loading' && <small role="status">Chargement des dessins…</small>}
      {status === 'error' && <small role="alert">Dessins enregistrés indisponibles. Rechargez la fiche pour les consulter.</small>}
      {status === 'ready' && missingView && !automatic && <small>
        Pour générer les vues manquantes, indiquez une longueur et une largeur hors tout positives. La largeur ne doit pas dépasser la longueur.
      </small>}
      <div className="project-towed-views">
        <DrawingView {...props} view="plan" />
        <DrawingView {...props} view="profile" />
      </div>
      {automatic && missingView && <small>
        Sur les schémas automatiques, la forme de la coque, la hauteur émergée et la position des spuds sont indicatives.
        Les caractéristiques non renseignées ne sont pas déduites.
      </small>}
    </section>
  );
}

function useDrawingPreview(client: SupabaseClient, view: View, drawing?: TowedDrawing, file?: File) {
  const path = view === 'plan' ? drawing?.path : drawing?.profilePath;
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

  return { path, url, failed, onError: () => setFailed(true) };
}

type ThumbnailProps = Pick<Props, 'client' | 'drawing' | 'automatic'> & {
  asset: Pick<ProjectTowedAssetRecord, 'photoStoragePath' | 'photoUrl'>;
  file?: File;
};

function ThumbnailImage({ client, drawing, asset, automatic, file }: ThumbnailProps) {
  const profile = useDrawingPreview(client, 'profile', drawing, file);
  const { photoStoragePath, photoUrl } = asset;
  const [photo, setPhoto] = useState<string>();
  const usePhoto = (!profile.path && !file) || profile.failed;
  useEffect(() => {
    if (!usePhoto || (!photoStoragePath && !photoUrl)) return;
    let active = true;
    void resolveProjectCatalogImageUrl(client, photoStoragePath, photoUrl)
      .then(url => { if (active) setPhoto(url); })
      .catch(() => { if (active) setPhoto(photoUrl); });
    return () => { active = false; };
  }, [client, photoStoragePath, photoUrl, usePhoto]);

  if (!usePhoto && profile.url) return <img alt="" data-source="profile" src={profile.url} onError={profile.onError}/>;
  if (usePhoto && photo) return <img alt="" data-source="photo" src={photo} onError={() => setPhoto('')}/>;
  const noPhoto = (!photoStoragePath && !photoUrl) || photo === '';
  if (!profile.path && !file && automatic && noPhoto) {
    return <img alt="" data-source="automatic" title="Schéma automatique" src={schematicUrl(automatic, 'profile')} />;
  }
  return <Ship size={17}/>;
}

export function ProjectTowedThumbnail(props: ThumbnailProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined');
  const { drawing, asset } = props;
  const hasMedia = Boolean(props.file || drawing?.profilePath || asset.photoStoragePath || asset.photoUrl || props.automatic);
  // Only keep the visible rows and a small scroll buffer of private images in memory.
  useEffect(() => {
    if (!hasMedia || !ref.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting),
      { root: ref.current.closest('[role="listbox"]'), rootMargin: '116px 0px' });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [hasMedia]);
  return <span ref={ref} className="project-catalog-list-avatar" aria-hidden="true">
    {hasMedia && visible
      ? <ThumbnailImage {...props} key={JSON.stringify([drawing?.profilePath, asset.photoStoragePath, asset.photoUrl])}/>
      : <Ship size={17}/>}
  </span>;
}

function DrawingView({ client, name, drawing, automatic, files, onFile, disabled, view }: Props & { view: View }) {
  const title = view === 'plan' ? 'Vue en plan' : 'Vue de profil';
  const file = files?.[view];
  const { path, url, failed, onError } = useDrawingPreview(client, view, drawing, file);
  const generated = !file && !path && automatic ? schematicUrl(automatic, view) : '';
  if (!onFile && !path && !generated) return null;
  return (
    <div className="project-towed-drawing" role="group" aria-label={title}>
      <div className="project-towed-drawing-title">
        <strong>{title}</strong>
        {generated && <small>Schéma automatique</small>}
      </div>
      {generated ? <img alt={title + ' du remorqué'} src={generated} data-source="automatic" />
        : url && !failed && <img alt={title + ' du remorqué'} src={url} onError={onError} />}
      {failed && <small role="alert">Dessin indisponible. Rechargez la fiche ou choisissez un autre fichier.</small>}
      {file && <small>{file.name}</small>}
      {(onFile || generated) && <div className="project-catalog-media-actions">
        {onFile && <label className="sp-button sp-button--secondary">
          <ImagePlus aria-hidden="true" size={16} />
          {file || path ? 'Remplacer' : 'Ajouter'} la {title.toLowerCase()}
          <input accept="image/png,image/jpeg" type="file" disabled={disabled}
            onChange={event => {
              const next = event.currentTarget.files?.[0];
              if (next) onFile(view, next);
              event.currentTarget.value = '';
            }}
          />
        </label>}
        {generated && <a className="sp-button sp-button--secondary" href={generated}
          aria-label={'Télécharger le SVG · ' + title}
          download={(name.trim().replace(/[\\/:*?"<>|]+/g, '-') || 'Remorqué') + ' - ' + title + '.svg'}>
          <Download aria-hidden="true" size={16} />Télécharger le SVG
        </a>}
        {onFile && file && <button type="button" className="sp-button sp-button--secondary" disabled={disabled}
          aria-label={'Annuler le choix · ' + title} onClick={() => onFile(view)}>
          <X aria-hidden="true" size={16} />Annuler le choix
        </button>}
      </div>}
    </div>
  );
}
