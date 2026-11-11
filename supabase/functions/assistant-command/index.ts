import { decryptSecret } from "../_shared/crypto.ts";
import { validateAction, validateCommandRequest } from "../_shared/policy.mjs";
import { authorize, jsonResponse, safeMethod } from "../_shared/runtime.ts";

const WINDOW_SECONDS = 60;
const MAX_REQUESTS_PER_WINDOW = 20;
const GROQ_MODEL = "llama-3.3-70b-versatile";
const allowedActions = [
  "open_app", "open_instagram", "call_contact", "set_alarm", "open_gallery", "find_photos",
  "instagram_next_reel", "instagram_previous_reel", "share_current_reel", "navigate_back", "navigate_home",
];

async function record(service: any, userId: string, requestId: string, outcome: string, actionType: string | null, feature: string, errorCategory: string | null, providerCalls: number) {
  const { error } = await service.from("command_logs").insert({
    user_id: userId,
    request_id: requestId,
    action_type: actionType,
    feature,
    outcome,
    error_category: errorCategory,
    provider_calls: providerCalls,
  });
  return !error;
}

Deno.serve(async (request: Request): Promise<Response> => {
  const methodError = safeMethod(request);
  if (methodError) return methodError;
  const auth = await authorize(request);
  if ("error" in auth) return auth.error;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  const command = validateCommandRequest(rawBody);
  if (!command) return jsonResponse({ error: "invalid_request" }, 400);

  try {
    const { data: permitted, error: limitError } = await auth.service.rpc("consume_command_rate_limit", {
      p_user_id: auth.user.id,
      p_window_seconds: WINDOW_SECONDS,
      p_max_requests: MAX_REQUESTS_PER_WINDOW,
    });
    if (limitError) return jsonResponse({ error: "rate_limit_unavailable" }, 503);
    if (!permitted) {
      const saved = await record(auth.service, auth.user.id, command.request_id, "rate_limited", null, "assistant", null, 0);
      if (!saved) return jsonResponse({ error: "request_unavailable" }, 503);
      return jsonResponse({ error: "rate_limited", retry_after_seconds: WINDOW_SECONDS }, 429);
    }

    const { data: modelSetting, error: modelSettingError } = await auth.service.from("app_settings")
      .select("setting_value").eq("setting_key", "groq_model").maybeSingle();
    if (modelSettingError) return jsonResponse({ error: "assistant_unavailable" }, 503);
    const selectedModel = typeof modelSetting?.setting_value === "string" ? modelSetting.setting_value : GROQ_MODEL;

    const { data: credential, error: credentialError } = await auth.service
      .from("groq_credentials").select("ciphertext,nonce,key_version,status").eq("singleton", true).maybeSingle();
    if (credentialError || !credential || credential.status !== "valid" || credential.key_version !== 1) {
      await record(auth.service, auth.user.id, command.request_id, "failed", null, "assistant", "provider", 0);
      return jsonResponse({ error: "assistant_unavailable" }, 503);
    }

    let groqKey: string;
    try {
      groqKey = await decryptSecret(credential.ciphertext, credential.nonce);
    } catch {
      await record(auth.service, auth.user.id, command.request_id, "failed", null, "assistant", "internal", 0);
      return jsonResponse({ error: "assistant_unavailable" }, 503);
    }

    let providerResponse: Response;
    try {
      providerResponse = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${groqKey}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({
          model: selectedModel,
          temperature: 0,
          max_tokens: 400,
          response_format: { type: "json_object" },
          messages: [
            {
              role: "system",
              content: `Interpret the operator command and return JSON only with exactly {"action":string,"arguments":object}. Choose only one action from ${allowedActions.join(", ")}. Never emit code, scripts, URLs, shell commands, additional fields, or actions outside this allowlist. Arguments are typed: open_app {app_id:string}; call_contact {contact_id:string}; set_alarm {time_24h:HH:MM,label:string}; find_photos {year:integer,month:integer}; share_current_reel {contact_id:string}; all other actions {}. If no safe supported action applies, return {"action":"unsupported_command","arguments":{}}; the backend rejects it. The device independently validates and confirms consequential actions.`,
            },
            { role: "user", content: command.transcript },
          ],
        }),
      });
    } catch {
      await record(auth.service, auth.user.id, command.request_id, "failed", null, "assistant", "provider", 1);
      return jsonResponse({ error: "assistant_temporarily_unavailable" }, 502);
    }

    if (!providerResponse.ok) {
      await record(auth.service, auth.user.id, command.request_id, "failed", null, "assistant", "provider", 1);
      return jsonResponse({ error: "assistant_temporarily_unavailable" }, 502);
    }
    let completion: any;
    try {
      completion = await providerResponse.json();
    } catch {
      await record(auth.service, auth.user.id, command.request_id, "failed", null, "assistant", "provider", 1);
      return jsonResponse({ error: "assistant_temporarily_unavailable" }, 502);
    }
    const content = completion?.choices?.[0]?.message?.content;
    let modelAction: unknown;
    try {
      modelAction = typeof content === "string" ? JSON.parse(content) : null;
    } catch {
      modelAction = null;
    }
    const validated = validateAction(modelAction);
    if (!validated) {
      const saved = await record(auth.service, auth.user.id, command.request_id, "rejected", null, "assistant", "validation", 1);
      if (!saved) return jsonResponse({ error: "request_unavailable" }, 503);
      return jsonResponse({ error: "unsupported_command" }, 422);
    }

    const { error: historyError } = await auth.service.from("assistant_history").insert({
      user_id: auth.user.id,
      operation_id: command.request_id,
      action_type: validated.action,
      outcome: "proposed",
    });
    if (historyError) return jsonResponse({ error: "request_unavailable" }, 503);
    const saved = await record(auth.service, auth.user.id, command.request_id, "interpreted", validated.action, validated.feature, null, 1);
    if (!saved) return jsonResponse({ error: "request_unavailable" }, 503);
    const requiresConfirmation = validated.action === "call_contact" || validated.action === "share_current_reel";
    return jsonResponse({
      operation_id: command.request_id,
      action: { action: validated.action, arguments: validated.arguments },
      requires_confirmation: requiresConfirmation,
      executable_code: false,
    });
  } catch {
    return jsonResponse({ error: "assistant_temporarily_unavailable" }, 502);
  }
});
