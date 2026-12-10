import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { loadAppEnv, type EnvSource } from './env';
import { capturePasswordCallback, preparePasswordUpdateIntent, recordPasswordUpdateAuthEvent } from './passwordUpdateIntent';
import { installDocumentDriveStorage } from '../features/documents/documentDriveStorage';

let cachedClient: SupabaseClient | null = null;

export function createSupabaseBrowserClient(source?: EnvSource): SupabaseClient {
  const env = loadAppEnv(source);
  const passwordCallback = capturePasswordCallback();
  const client = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  installDocumentDriveStorage(client);
  preparePasswordUpdateIntent(client, passwordCallback);
  // Listen immediately: an invitation's SIGNED_IN can precede React mounting.
  client.auth.onAuthStateChange((event, session) => recordPasswordUpdateAuthEvent(client, event, session));
  return client;
}

// The comparison build injects its in-memory fixture before mounting React.
export function installDesignDemoClient(client: SupabaseClient): void {
  if (import.meta.env.SEAPILOT_APPLE_DEMO === true) cachedClient = client;
}

export function getSupabaseClient(): SupabaseClient {
  if (import.meta.env.SEAPILOT_APPLE_DEMO === true && !cachedClient) {
    throw new Error('Le client de démonstration SeaPilot est indisponible.');
  }
  if (!cachedClient) {
    cachedClient = createSupabaseBrowserClient();
  }

  return cachedClient;
}

export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, property, receiver) {
    const client = getSupabaseClient();
    const value = Reflect.get(client, property, receiver);

    return typeof value === 'function' ? value.bind(client) : value;
  },
});
