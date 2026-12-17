import type { SupabaseClient } from '@supabase/supabase-js';
import { CalendarDays, Copy, Link2 } from 'lucide-react';
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { AppDialog } from '../../components/AppDialog';
import {
  createPlanningCalendarSubscription,
  fetchPlanningCalendarSubscription,
  revokePlanningCalendarSubscription,
  type PlanningCalendarSubscription,
} from './personalCalendarQueries';
import './personalCalendar.css';

interface Props {
  client: SupabaseClient;
  isOpen: boolean;
  onClose: () => void;
  previewMode: boolean;
}

interface IssuedLink {
  client: SupabaseClient;
  url: string;
  createdAt: string;
}

function verifiedLink(link: IssuedLink | null, client: SupabaseClient, status: PlanningCalendarSubscription | null) {
  return status?.eligible && status.active && status.created_at && link?.client === client
    && link.createdAt === status.created_at ? link : null;
}

export function PersonalPlanningCalendar(props: Props) {
  // Only the link survives closing. Each opening must verify its status again.
  const [link, setLink] = useState<IssuedLink | null>(null);
  if (!props.isOpen) return null;
  return <CalendarDialog {...props} key={props.previewMode ? 'preview' : 'live'} link={link} setLink={setLink} />;
}

function CalendarDialog({ client, onClose, previewMode, link, setLink }: Props & {
  link: IssuedLink | null;
  setLink: Dispatch<SetStateAction<IssuedLink | null>>;
}) {
  const [verified, setVerified] = useState<{ client: SupabaseClient; status: PlanningCalendarSubscription } | null>(null);
  const subscription = verified?.client === client ? verified.status : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [confirmation, setConfirmation] = useState<'replace' | 'revoke' | null>(null);
  const alive = useRef(true);
  const loading = !previewMode && !subscription && !error;
  const active = subscription?.eligible && subscription.active;
  const url = verifiedLink(link, client, subscription)?.url;

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    if (previewMode) return;
    let mounted = true;
    fetchPlanningCalendarSubscription(client)
      .then((status) => {
        if (!mounted) return;
        setVerified({ client, status });
        setLink((previous) => verifiedLink(previous, client, status));
      })
      .catch(() => { if (mounted) setError('Impossible de charger votre calendrier personnel. Fermez cette fenêtre et réessayez.'); });
    return () => { mounted = false; };
  }, [client, previewMode, setLink]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); }
    catch (cause) {
      if (!alive.current) return;
      // A failed response can leave the outcome of a replacement or revocation unknown.
      setVerified(null);
      setConfirmation(null);
      setError(cause instanceof Error ? cause.message : 'Une erreur est survenue. Réessayez.');
    }
    finally { if (alive.current) setBusy(false); }
  }

  async function createLink() {
    const next = await createPlanningCalendarSubscription(client);
    if (!alive.current) return;
    setLink({ client, ...next });
    setVerified({ client, status: { active: true, eligible: true, created_at: next.createdAt } });
    setConfirmation(null);
    setMessage('Lien créé. Copiez-le dans votre application de calendrier avant de quitter SeaPilot.');
  }

  async function revokeLink() {
    await revokePlanningCalendarSubscription(client);
    if (!alive.current) return;
    setLink(null);
    setVerified({ client, status: { active: false, eligible: true, created_at: null } });
    setConfirmation(null);
    setMessage('Abonnement désactivé. L’ancien lien ne donne plus accès à votre planning.');
  }

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      if (alive.current) setMessage('Lien copié. Ajoutez-le comme abonnement dans votre calendrier.');
    } catch {
      if (alive.current) setError('La copie automatique est indisponible. Sélectionnez et copiez le lien ci-dessus.');
    }
  }

  const disabled = busy || loading || previewMode || !subscription?.eligible;
  return (
    <AppDialog
      description="À ajouter une seule fois dans votre calendrier, en lecture seule."
      icon={<CalendarDays aria-hidden="true" size={22} />}
      isBusy={busy}
      onClose={onClose}
      size="md"
      title="Mon planning (.ics)"
    >
      <div className="personal-calendar">
        {loading ? <p role="status">Chargement de votre calendrier…</p> : null}
        {previewMode ? <p className="personal-calendar-note">Le calendrier personnel est disponible avec votre compte connecté. La préversion utilise uniquement des données de démonstration.</p> : null}
        {!loading && subscription && !subscription.eligible ? <p className="personal-calendar-note">Ce compte doit être lié à une fiche du personnel avec un accès au planning. Contactez votre administrateur.</p> : null}
        <section>
          <h3>Suivre les nouvelles diffusions</h3>
          <p>Votre calendrier récupère les nouvelles diffusions à son rythme. Conservez le lien HTTPS complet et gardez-le privé. Il donne accès à votre planning.</p>
          {url ? <>
            <label htmlFor="personal-calendar-url">Lien personnel d’abonnement</label>
            <div className="personal-calendar-link">
              <input autoComplete="off" id="personal-calendar-url" onFocus={(event) => event.target.select()} readOnly type="text" value={url} />
              <button aria-label="Copier le lien d’abonnement" disabled={busy} onClick={() => void run(copyLink)} type="button"><Copy aria-hidden="true" size={17} /> Copier</button>
            </div>
            <p className="personal-calendar-note">Ce lien est visible uniquement pendant cette session.</p>
          </> : <>
            {active ? <p>Un abonnement est déjà actif. Si vous l’avez ajouté à votre calendrier, vous n’avez rien à refaire. Remplacer le lien arrêtera la synchronisation de l’ancien abonnement.</p> : null}
            <button disabled={disabled} onClick={() => active ? setConfirmation('replace') : void run(createLink)} type="button"><Link2 aria-hidden="true" size={17} /> {active ? 'Remplacer le lien d’abonnement' : 'Créer mon lien d’abonnement'}</button>
          </>}
          <ul className="personal-calendar-help">
            <li><strong>iPhone et iPad</strong> · Calendrier → Calendriers → Nouv. calendrier → Ajouter un calendrier avec abonnement. Collez le lien, puis touchez S’abonner.</li>
            <li><strong>Mac</strong> · Calendrier → Fichier → Nouvel abonnement à un calendrier. Collez le lien, puis cliquez sur S’abonner.</li>
            <li><strong>Outlook</strong> · Ajouter un calendrier → S’abonner à partir du web.</li>
            <li><strong>Google Agenda</strong> · Autres agendas → À partir de l’URL.</li>
          </ul>
          <p className="personal-calendar-note">Si l’alerte « Connexion non sécurisée » apparaît, annulez l’ajout. Vérifiez que le lien commence par https:// et réessayez avec ce même lien une fois l’incident résolu.</p>
          {active ? <button className="is-secondary" disabled={disabled} onClick={() => setConfirmation('revoke')} type="button">Désactiver l’abonnement</button> : null}
          {active && confirmation ? <div className="personal-calendar-confirm" role="group" aria-label="Confirmer la modification de l’abonnement">
            <p>{confirmation === 'replace' ? 'L’ancien lien cessera de fonctionner. Ajoutez ensuite le nouveau lien dans votre calendrier.' : 'Votre calendrier ne recevra plus les nouvelles diffusions avec ce lien.'}</p>
            <div><button className="is-secondary" disabled={busy} onClick={() => setConfirmation(null)} type="button">Annuler</button><button className="is-danger" disabled={busy} onClick={() => void run(confirmation === 'replace' ? createLink : revokeLink)} type="button">{confirmation === 'replace' ? 'Confirmer le remplacement' : 'Confirmer la désactivation'}</button></div>
          </div> : null}
        </section>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        {message ? <p className="personal-calendar-message" role="status">{message}</p> : null}
      </div>
    </AppDialog>
  );
}
