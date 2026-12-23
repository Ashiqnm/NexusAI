// Only the publishable key and project URL are allowed in the browser.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

function initSupabase() {
  if (!url || !key?.startsWith('sb_publishable_')) return null
  try {
    if (new URL(url).protocol !== 'https:') return null
    return createClient(url, key, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        storage: window.sessionStorage,
        detectSessionInUrl: false,
      },
    })
  } catch {
    // Fail closed without logging configuration or credentials.
    return null
  }
}

export const supabase = initSupabase()
