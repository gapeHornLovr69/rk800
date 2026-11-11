import { authorize, jsonResponse, safeMethod, writeAudit } from "../_shared/runtime.ts";

Deno.serve(async (request: Request): Promise<Response> => {
  const methodError = safeMethod(request);
  if (methodError) return methodError;
  const auth = await authorize(request, true);
  if ("error" in auth) return auth.error;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1 ||
      !["overview", "activity"].includes(String((body as Record<string, unknown>).action))) {
    return jsonResponse({ error: "invalid_request" }, 400);
  }

  try {
    const [{ data, error }, { data: credential, error: credentialError }] = await Promise.all([
      auth.service.rpc("admin_analytics_snapshot"),
      auth.service.from("groq_credentials").select("status").eq("singleton", true).maybeSingle(),
    ]);
    if (error || credentialError || !data || typeof data !== "object") return jsonResponse({ error: "analytics_unavailable" }, 503);
    const outcomes = data.outcomes_30d ?? {};
    const features = data.feature_usage_30d ?? {};
    const registrations = Number(data.registrations_30d ?? 0);
    const audited = await writeAudit(auth.service, auth.user.id, "analytics_viewed", "succeeded");
    if (!audited) return jsonResponse({ error: "audit_unavailable" }, 503);
    return jsonResponse({
      totalUsers: Number(data.total_users ?? 0),
      activeUsers: Number(data.active_users_30d ?? 0),
      registrationsThisPeriod: registrations,
      commandCount: Number(data.command_count_30d ?? 0),
      featureCount: Object.keys(features).length,
      apiRequests: Number(outcomes.provider_calls ?? 0),
      errorCount: Number(outcomes.failed ?? 0) + Number(outcomes.rejected ?? 0),
      registrations: [{ label: "Last 30 days", count: registrations }],
      services: [{ label: "Groq", state: credential?.status === "valid" ? "online" : credential ? "invalid" : "not configured" }],
    });
  } catch {
    return jsonResponse({ error: "analytics_unavailable" }, 503);
  }
});
