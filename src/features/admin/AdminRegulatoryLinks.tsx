import type { SupabaseClient } from '@supabase/supabase-js';
import { ExternalLink, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import {
  REGULATORY_CATEGORY_LABELS, RegulatoryDeletionConflictError, type RegulatoryCategory, type RegulatoryText,
} from '../regulatoryLibrary/regulatoryModel';
import { deleteRegulatoryPreviewText, readRegulatoryPreview } from '../regulatoryLibrary/regulatoryPreview';
import { deleteRegulatoryText, fetchRegulatoryTexts } from '../regulatoryLibrary/regulatoryQueries';

interface AdminRegulatoryLinksProps {
  client: SupabaseClient;
  previewMode: boolean;
  categories: RegulatoryCategory[];
}

function RegulatorySource({ text, confirming = false }: { text: RegulatoryText; confirming?: boolean }) {
  return (
    <div className="admin-regulatory__source">
      {text.is_primary && <small>Source principale</small>}
      {text.url && !confirming ? (
        <a href={text.url} target="_blank" rel="noopener noreferrer">
          {text.title} <ExternalLink size={14} aria-hidden="true" />
        </a>
      ) : <strong>{text.title}</strong>}
      {text.url && <small>{text.url}</small>}
      {text.attachment_name && <small>Pièce jointe · {text.attachment_name}</small>}
    </div>
  );
}

export function AdminRegulatoryLinks({ client, previewMode, categories }: AdminRegulatoryLinksProps) {
  const [category, setCategory] = useState(categories[0]);
  const [texts, setTexts] = useState<RegulatoryText[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [reload, setReload] = useState(0);
  const [pending, setPending] = useState<RegulatoryText | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Error | null>(null);
  const [notice, setNotice] = useState('');
  const statusRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    let active = true;
    const request = previewMode ? Promise.resolve(readRegulatoryPreview().texts) : fetchRegulatoryTexts(client);
    void request.then((data) => {
      if (active) setTexts(data);
    }).catch(() => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [client, previewMode, reload]);

  useEffect(() => {
    if (notice) statusRef.current?.focus();
  }, [notice]);

  function refresh() {
    setPending(null);
    setTexts(null);
    setLoadError(false);
    setReload((value) => value + 1);
  }

  async function confirmDeletion() {
    if (!pending || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      if (previewMode) deleteRegulatoryPreviewText(pending);
      else await deleteRegulatoryText(client, pending);
      setTexts((current) => current?.filter((text) => text.id !== pending.id) ?? null);
      setPending(null);
      setNotice(`Lien « ${pending.title} » supprimé${previewMode ? ' de la démonstration' : ''}.`);
    } catch (error) {
      setFailure(error instanceof Error ? error : new Error('Impossible de supprimer ce lien. Réessayez.'));
    } finally {
      setBusy(false);
    }
  }

  const links = texts?.filter((text) => text.category === category);
  return (
    <section className="admin-panel admin-regulatory" aria-labelledby="admin-regulatory-title">
      <header>
        <h2 id="admin-regulatory-title">Liens réglementaires</h2>
        <p className="admin-section-description">
          {previewMode ? 'Démonstration · les modifications s’effacent au rechargement de la page.'
            : 'La suppression retire le lien de la bibliothèque et du carnet de veille pour toute la société.'}
        </p>
      </header>
      <div className="admin-regulatory__categories" role="group" aria-label="Rubrique réglementaire">
        {categories.map((key) => (
          <button key={key} type="button" aria-pressed={key === category}
            onClick={() => { setCategory(key); setNotice(''); }}>
            {REGULATORY_CATEGORY_LABELS[key]}
          </button>
        ))}
      </div>
      {notice && <p className="admin-success" role="status" tabIndex={-1} ref={statusRef}>{notice}</p>}
      {loadError ? (
        <div role="alert">
          <p className="form-error">Impossible de charger les liens réglementaires.</p>
          <button type="button" className="sp-button sp-button--secondary" onClick={refresh}>Réessayer</button>
        </div>
      ) : !links ? <p role="status">Chargement des liens…</p>
        : !links.length ? <p>Aucun lien dans cette rubrique.</p> : (
          <ul aria-label={REGULATORY_CATEGORY_LABELS[category]}>
            {links.map((text) => (
              <li key={text.id}>
                <RegulatorySource text={text} />
                <button type="button" className="sp-button admin-regulatory__remove"
                  aria-label={`Supprimer le lien ${text.title}`}
                  onClick={() => { setFailure(null); setNotice(''); setPending(text); }}>
                  <Trash2 size={16} aria-hidden="true" /> Supprimer
                </button>
              </li>
            ))}
          </ul>
        )}
      {pending && (
        <AppDialog title="Supprimer ce lien ?" eyebrow={REGULATORY_CATEGORY_LABELS[pending.category]}
          size="sm" icon={<Trash2 size={20} aria-hidden="true" />} isBusy={busy} onClose={() => setPending(null)}
          footer={(
            <div className="app-dialog__actions">
              <button type="button" className="sp-button sp-button--secondary" disabled={busy} onClick={() => setPending(null)}>Annuler</button>
              {failure instanceof RegulatoryDeletionConflictError ? (
                <button type="button" className="sp-button sp-button--primary" onClick={refresh}>Actualiser la liste</button>
              ) : (
                <button type="button" className="sp-button sp-button--danger" disabled={busy} onClick={confirmDeletion}>
                  {busy ? 'Suppression…' : 'Supprimer le lien'}
                </button>
              )}
            </div>
          )}>
          <RegulatorySource text={pending} confirming />
          <p>{previewMode ? 'Ce lien sera retiré de la démonstration uniquement.'
            : 'Le lien disparaîtra de la bibliothèque et du carnet de veille pour toute la société. Les revues passées seront conservées mais ne seront plus affichées.'}</p>
          {failure && <p className="form-error" role="alert">{failure.message}</p>}
        </AppDialog>
      )}
    </section>
  );
}
