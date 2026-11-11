import { decryptSecret, encryptSecret } from "../_shared/crypto.ts";
import { authorize, jsonResponse, safeMethod, writeAudit } from "../_shared/runtime.ts";

const DEFAULT_MODEL = "llama-3.3-70b-versatile";
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const validGroqKey = (value: unknown): value is string => typeof value === "string" && /^gsk_[A-Za-z0-9_-]{20,500}$/.test(value);

async function availableModels(key: string): Promise<string[] | null> {
  try {
    const response = await fetch("https://api.groq.com/openai/v1/models", {
      method: "GET",
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return null;
    const payload = await response.json();
    return Array.isArray(payload?.data)
      ? payload.data.map((item: any) => item?.id).filter((id: unknown): id is string => typeof id === "string" && id.length <= 160).slice(0, 200)
      : null;
  } catch {
    return null;
  }
}

async function testProvider(key: string): Promise<"valid" | "invalid" | "unavailable"> {
  const models = await availableModels(key);
  if (models) return "valid";
  try {
    const response = await fetch("https://api.groq.com/openai/v1/models", {
      method: "GET", headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 401 || response.status === 403) return "invalid";
  } catch {
    return "unavailable";
  }
  return "unavailable";
}

async function statusPayload(service: any) {
  const [{ data: credential, error: credentialError }, { data: modelSetting, error: modelError }, { data: analytics, error: analyticsError }] = await Promise.all([
    service.from("groq_credentials").select("ciphertext,nonce,status,last_tested_at").eq("singleton", true).maybeSingle(),
    service.from("app_settings").select("setting_value").eq("setting_key", "groq_model").maybeSingle(),
    service.rpc("admin_analytics_snapshot"),
  ]);
  if (credentialError || modelError || analyticsError) throw new Error("configuration unavailable");
  const configured = Boolean(credential);
  const valid = credential?.status === "valid";
  let models: string[] = [];
  if (valid && credential) {
    try {
      const key = await decryptSecret(credential.ciphertext, credential.nonce);
      models = await availableModels(key) ?? [];
    } catch {
      models = [];
    }
  }
  const usage = analytics?.outcomes_30d ?? {};
  const model = typeof modelSetting?.setting_value === "string" ? modelSetting.setting_value : DEFAULT_MODEL;
  return {
    configured,
    valid,
    lastTestedAt: credential?.last_tested_at ?? null,
    model,
    availableModels: models,
    usage: { requests: Number(usage.provider_calls ?? 0), errors: Number(usage.failed ?? 0) + Number(usage.rejected ?? 0) },
  };
}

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
  if (!isRecord(body) || typeof body.action !== "string") return jsonResponse({ error: "invalid_request" }, 400);
  if (!["status", "select-model", "replace"].includes(body.action)) return jsonResponse({ error: "invalid_action" }, 400);

  try {
    const { data: withinLimit, error: rateLimitError } = await auth.service.rpc("consume_command_rate_limit", {
      p_user_id: auth.user.id,
      p_window_seconds: 60,
      p_max_requests: 20,
    });
    if (rateLimitError) return jsonResponse({ error: "rate_limit_unavailable" }, 503);
    if (withinLimit !== true) return jsonResponse({ error: "rate_limited" }, 429);

    if (body.action === "status") {
      if (Object.keys(body).length !== 1) return jsonResponse({ error: "invalid_request" }, 400);
      return jsonResponse(await statusPayload(auth.service));
    }

    if (body.action === "select-model") {
      if (Object.keys(body).length !== 2 || typeof body.model !== "string" || body.model.length < 1 || body.model.length > 160) {
        return jsonResponse({ error: "invalid_model" }, 400);
      }
      const { data: credential, error } = await auth.service.from("groq_credentials")
        .select("ciphertext,nonce,status").eq("singleton", true).maybeSingle();
      if (error || !credential || credential.status !== "valid") return jsonResponse({ error: "groq_not_configured" }, 409);
      const key = await decryptSecret(credential.ciphertext, credential.nonce);
      const models = await availableModels(key);
      if (!models) return jsonResponse({ error: "provider_unavailable" }, 502);
      if (!models.includes(body.model)) return jsonResponse({ error: "model_unavailable" }, 400);
      const { error: saveError } = await auth.service.rpc("select_groq_model", {
        p_model: body.model,
        p_actor_id: auth.user.id,
      });
      if (saveError) return jsonResponse({ error: "model_update_unavailable" }, 503);
      return jsonResponse(await statusPayload(auth.service));
    }

    // Test the submitted key in memory; only encrypt and store it after provider validation.
    if (body.action === "replace") {
      if (Object.keys(body).length !== 2 || !validGroqKey(body.candidate)) return jsonResponse({ error: "invalid_candidate" }, 400);
      let candidateKey = body.candidate;
      body.candidate = "";
      const testResult = await testProvider(candidateKey);
      if (testResult === "unavailable") {
        candidateKey = "";
        const audited = await writeAudit(auth.service, auth.user.id, "groq_key_tested", "failed");
        return audited ? jsonResponse({ error: "provider_unavailable" }, 502) : jsonResponse({ error: "audit_unavailable" }, 503);
      }
      const testedAt = new Date().toISOString();
      if (testResult === "invalid") {
        candidateKey = "";
        const audited = await writeAudit(auth.service, auth.user.id, "groq_key_tested", "rejected");
        return audited ? jsonResponse({ error: "invalid_candidate" }, 422) : jsonResponse({ error: "audit_unavailable" }, 503);
      }
      if (!await writeAudit(auth.service, auth.user.id, "groq_key_tested", "succeeded")) {
        candidateKey = "";
        return jsonResponse({ error: "audit_unavailable" }, 503);
      }
      const encrypted = await encryptSecret(candidateKey);
      candidateKey = "";
      const { error: promoteError } = await auth.service.rpc("promote_groq_credential", {
        p_ciphertext: encrypted.ciphertext,
        p_nonce: encrypted.nonce,
        p_tested_at: testedAt,
        p_actor_id: auth.user.id,
      });
      if (promoteError) return jsonResponse({ error: "key_replacement_unavailable" }, 503);
      return jsonResponse(await statusPayload(auth.service));
    }

    return jsonResponse({ error: "invalid_action" }, 400);
  } catch {
    return jsonResponse({ error: "key_operation_unavailable" }, 503);
  }
});
