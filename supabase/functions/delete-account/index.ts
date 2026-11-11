import { isRecentAuthentication } from "../_shared/policy.mjs";
import { authorize, jsonResponse, safeMethod } from "../_shared/runtime.ts";

function jwtAuthTime(token: string): number | null {
  try {
    const payload = token.split(".")[1];
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(atob(base64 + "=".repeat((4 - base64.length % 4) % 4)));
    return Number.isInteger(decoded.auth_time) ? decoded.auth_time : null;
  } catch {
    return null;
  }
}

Deno.serve(async (request: Request): Promise<Response> => {
  const methodError = safeMethod(request);
  if (methodError) return methodError;
  const auth = await authorize(request);
  if ("error" in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).length !== 1 || (body as Record<string, unknown>).confirm !== "DELETE") {
    return jsonResponse({ error: "explicit_confirmation_required" }, 400);
  }
  const authTime = jwtAuthTime(auth.token);
  if (!isRecentAuthentication(authTime, Math.floor(Date.now() / 1000), 300)) {
    return jsonResponse({ error: "recent_reauthentication_required" }, 401);
  }

  try {
    // Removing auth.users cascades through all user-owned records and invalidates sessions.
    const { error } = await auth.service.auth.admin.deleteUser(auth.user.id, false);
    if (error) return jsonResponse({ error: "account_deletion_unavailable" }, 502);
    const { error: auditError } = await auth.service.rpc("record_deletion_audit");
    if (auditError) return jsonResponse({ error: "deletion_completed_audit_unavailable" }, 503);
    return jsonResponse({ deleted: true, sessions_revoked: true });
  } catch {
    return jsonResponse({ error: "account_deletion_unavailable" }, 502);
  }
});
