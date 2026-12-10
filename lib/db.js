// Supabase state store - single-row table `owofarm_state` (id = 1).
import { createClient } from '@supabase/supabase-js';
import { cfg } from './config.js';

let client = null;

export function db() {
  if (!client) {
    if (!cfg.supabaseUrl || !cfg.supabaseKey) {
      throw new Error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY set nahi hai');
    }
    client = createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

export async function getState() {
  const { data, error } = await db().from('owofarm_state').select('*').eq('id', 1).maybeSingle();
  if (error) throw new Error(`state read: ${error.message}`);
  return data;
}

export async function patchState(patch) {
  const { data, error } = await db()
    .from('owofarm_state')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', 1)
    .select('*')
    .maybeSingle();
  if (error) throw new Error(`state write: ${error.message}`);
  return data;
}

/**
 * Tick lock: ek saath do tick na chalein.
 * Agar last_tick_at cutoff se purana hai to lock mil jayega (row update hokar aati hai).
 */
export async function acquireTickLock(cutoffIso) {
  const { data, error } = await db()
    .from('owofarm_state')
    .update({ last_tick_at: new Date().toISOString() })
    .eq('id', 1)
    .lt('last_tick_at', cutoffIso)
    .select('id');
  if (error) throw new Error(`tick lock: ${error.message}`);
  return Array.isArray(data) && data.length > 0;
}
