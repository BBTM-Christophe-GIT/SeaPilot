import { BookOpen, Download, ExternalLink, Star } from 'lucide-react';
import { useRef, useState } from 'react';
import { AppDialog } from '../../components/AppDialog';
import { regulatoryIcon } from './regulatoryIcon';
import { REGULATORY_CATEGORY_LABELS, regulatoryUrl, type RegulatoryCategory, type RegulatoryText } from './regulatoryModel';
import type { useRegulatoryFavorites } from './useRegulatoryFavorites';
import './regulatoryFavoriteAttachments.css';

type Favorites = ReturnType<typeof useRegulatoryFavorites>;

export function FavoriteButton({ text, favorites, showTitle = false, onRemove }: {
  text: RegulatoryText; favorites: Favorites; showTitle?: boolean; onRemove?: () => void;
}) {
  const active = Boolean(favorites.ids?.has(text.id));
  const Icon = regulatoryIcon(text);
  return (
    <button type="button" className={showTitle ? 'reg-favorites__option' : 'reg-favorites__star'}
      aria-pressed={active} aria-busy={favorites.pending === text.id}
      aria-disabled={!favorites.ids || Boolean(favorites.pending)}
      aria-label={active ? `Retirer ${text.title} des favoris` : `Ajouter ${text.title} aux favoris`}
      title={active ? 'Retirer des favoris' : 'Ajouter aux favoris'}
      onClick={async () => {
        if (!favorites.ids || favorites.pending) return;
        if (await favorites.toggle(text.id)) onRemove?.();
      }}>
      {showTitle && <>
        <Icon size={22} aria-hidden="true" />
        <span>
          {text.title}
          {regulatoryUrl(text.url) && <small>{text.url}</small>}
          {text.attachment_path && <small>{text.attachment_name || 'Pièce jointe'}</small>}
        </span>
      </>}
      <Star aria-hidden="true" size={19} fill={active ? 'currentColor' : 'none'} />
    </button>
  );
}

export function RegulatoryFavorites({ texts, category, favorites, openPdf, selectedId, download }: {
  texts: RegulatoryText[]; category: RegulatoryCategory; favorites: Favorites;
  openPdf: (id: string) => void; selectedId: string;
  download: (path: string, name: string) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const chooseButton = useRef<HTMLButtonElement>(null);
  const selected = texts.filter((text) => favorites.ids?.has(text.id));
  const error = favorites.error && <p role="alert" className="reg-library__error">{favorites.error}</p>;

  return (
    <section className="reg-favorites" aria-labelledby="reg-favorites-title">
      <header>
        <h2 id="reg-favorites-title">Mes favoris</h2>
        {!favorites.ids && favorites.error ? (
          <button type="button" className="sp-button sp-button--secondary" onClick={favorites.retry}>Réessayer</button>
        ) : (
          <button type="button" ref={chooseButton} className="sp-button sp-button--secondary" aria-haspopup="dialog"
            disabled={!favorites.ids} onClick={() => setChoosing(true)}>
            <Star size={16} aria-hidden="true" /> Choisir mes favoris
          </button>
        )}
      </header>
      {!choosing && error}
      {!favorites.ids && !favorites.error && <p role="status">Chargement des favoris…</p>}
      {favorites.ids && !selected.length && (
        <p>Activez l’étoile d’une référence dans le carnet de veille pour la retrouver ici.</p>
      )}
      {selected.length > 0 && (
        <div className="reg-library__direct-links">
          {selected.map((text) => {
            const Icon = regulatoryIcon(text);
            const url = regulatoryUrl(text.url);
            const pdf = url?.pathname.toLowerCase().endsWith('.pdf');
            const path = text.attachment_path;
            const name = text.attachment_name || 'Pièce jointe';
            const heading = (
              <>
                <span className="reg-favorites__icon"><Icon size={30} strokeWidth={1.75} aria-hidden="true" /></span>
                <span className="reg-favorites__title">{text.title}</span>
              </>
            );
            return (
              <article key={text.id} aria-label={text.title} className={url && path ? 'reg-favorites__mixed' : undefined}>
                {url && (
                  <a className="reg-favorites__link" href={text.url} title={text.title} aria-label={`${text.title} (nouvel onglet)`}
                    target="_blank" rel="noopener noreferrer">
                    {heading}
                    {pdf ? <ExternalLink className="reg-favorites__external" size={14} aria-hidden="true" /> : (
                      <span className="reg-favorites__domain"><span>{url.hostname.replace(/^www\./, '')}</span><ExternalLink size={13} aria-hidden="true" /></span>
                    )}
                  </a>
                )}
                {!url && !path && <div className="reg-favorites__link" title={text.title}>{heading}</div>}
                {pdf && (
                  <button type="button" className="reg-favorites__pdf" aria-label="Lire le PDF dans SeaPilot"
                    aria-pressed={selectedId === text.id} onClick={() => openPdf(text.id)}>
                    <BookOpen size={15} aria-hidden="true" /> Lire le PDF
                  </button>
                )}
                {path && (
                  <button type="button" className={url ? 'reg-favorites__download' : 'reg-favorites__link'}
                    title={name} aria-label={`Télécharger ${name}`} onClick={() => download(path, name)}>
                    {!url && heading}
                    <span className="reg-favorites__domain"><Download size={15} aria-hidden="true" /> Télécharger</span>
                  </button>
                )}
                <FavoriteButton text={text} favorites={favorites} onRemove={() => chooseButton.current?.focus()} />
              </article>
            );
          })}
        </div>
      )}
      {choosing && (
        <AppDialog title="Choisir mes favoris" eyebrow={REGULATORY_CATEGORY_LABELS[category]}
          icon={<Star size={20} aria-hidden="true" />} onClose={() => setChoosing(false)} isBusy={Boolean(favorites.pending)}
          description="Chaque étoile met à jour vos favoris personnels immédiatement."
          footer={<div className="app-dialog__actions">
            <button type="button" className="sp-button sp-button--primary" disabled={Boolean(favorites.pending)}
              onClick={() => setChoosing(false)}>Terminé</button>
          </div>}>
          {error}
          <div className="reg-favorites__options">
            {texts.map((text) => <FavoriteButton key={text.id} text={text} favorites={favorites} showTitle />)}
          </div>
        </AppDialog>
      )}
    </section>
  );
}
