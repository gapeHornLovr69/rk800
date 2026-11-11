import { supabase } from './supabase'

export async function invokeFunction<T>(name: string, body: Record<string, unknown> = {}): Promise<T> {
  if (!supabase) throw new Error('Backend connection is not configured.')
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    // Edge Functions should return sanitized errors. Do not surface request bodies or credentials.
    const message = error.message.toLowerCase().includes('fetch')
      ? 'Backend is unreachable. Check the connection and retry.'
      : error.message
    throw new Error(message || 'The backend request failed.')
  }
  return data as T
}
