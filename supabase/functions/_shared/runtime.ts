import { createClient, type SupabaseClient, type User } from "https://esm.sh/@supabase/supabase-js@2";

type AuthorizationResult =
  | { error: Response }
  | { user: User; token: string; anon: SupabaseClient; service: SupabaseClient };

export const corsHeaders = {
  "Access-Control-Allow-Origin": Deno.env.get("APP_ALLOWED_ORIGIN") ?? "null",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Vary": "Origin",
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export function preflight(request: Request): Response | null {
  return request.method === "OPTIONS" ? new Response("ok", { headers: corsHeaders }) : null;
}

export function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`missing environment variable: ${name}`);
  return value;
}

export function makeClients() {
  const url = env("SUPABASE_URL");
  const anon = createClient(url, env("SUPABASE_ANON_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const service = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return { anon, service };
}

export async function authorize(request: Request, requireAdmin = false): Promise<AuthorizationResult> {
  const authorization = request.headers.get("Authorization") ?? "";
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match) return { error: jsonResponse({ error: "unauthorized" }, 401) } as const;
  const { anon, service } = makeClients();
  const { data, error } = await anon.auth.getUser(match[1]);
  if (error || !data.user) return { error: jsonResponse({ error: "unauthorized" }, 401) } as const;
  if (requireAdmin) {
    const user = data.user as typeof data.user & { email_confirmed_at?: string | null };
    const providers = user.app_metadata?.providers;
    const googleIdentity = user.app_metadata?.provider === "google" ||
      (Array.isArray(providers) && providers.includes("google"));
    if (!user.email || !user.email_confirmed_at || !googleIdentity) {
      return { error: jsonResponse({ error: "verified_google_identity_required" }, 403) } as const;
    }
    const { data: role, error: roleError } = await service
      .from("admin_roles").select("user_id").eq("user_id", data.user.id).eq("role", "admin").maybeSingle();
    if (roleError) return { error: jsonResponse({ error: "authorization_unavailable" }, 503) } as const;
    if (!role) return { error: jsonResponse({ error: "forbidden" }, 403) } as const;
  }
  return { user: data.user, token: match[1], anon, service } as const;
}

export async function writeAudit(
  service: ReturnType<typeof makeClients>["service"],
  actorId: string | null,
  actionCategory: string,
  outcome: "succeeded" | "failed" | "rejected",
): Promise<boolean> {
  const { error } = await service.from("admin_audit_logs").insert({
    actor_id: actorId,
    action_category: actionCategory,
    outcome,
  });
  return !error;
}

export function safeMethod(request: Request, allowed: string[] = ["POST"]): Response | null {
  if (request.method === "OPTIONS") return preflight(request) ?? jsonResponse({ error: "preflight_unavailable" }, 500);
  if (!allowed.includes(request.method)) return jsonResponse({ error: "method_not_allowed" }, 405);
  return null;
}
