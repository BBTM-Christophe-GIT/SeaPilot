import { useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Paperclip } from 'lucide-react';
import { downloadHrActionAttachment } from './hrActionPlanning';
import './hrActionAttachment.css';

export function HrActionAttachment({ client, path, name }: { client: SupabaseClient; path: string; name: string }) {
  const [state, setState] = useState<'idle' | 'downloading' | 'failed'>('idle');

  async function download() {
    if (state === 'downloading') return;
    setState('downloading');
    try {
      await downloadHrActionAttachment(client, path, name);
      setState('idle');
    } catch {
      setState('failed');
    }
  }

  return <div className="hr-actions__attachment">
    <button className="sp-button sp-button--secondary" type="button" onClick={download}
      aria-disabled={state === 'downloading'} aria-busy={state === 'downloading'} aria-label={`Télécharger ${name}`}>
      <Paperclip aria-hidden="true" size={16} /><span>{state === 'downloading' ? 'Téléchargement…' : name}</span>
    </button>
    {state === 'failed' && <p className="hr-actions__error" role="alert">Impossible de télécharger la pièce jointe. Réessayez.</p>}
  </div>;
}
