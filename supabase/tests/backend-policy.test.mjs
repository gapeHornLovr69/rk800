import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { ACTIONS, GENDERS, allowlistedUser, isRecentAuthentication, validateAction, validateCommandRequest } from "../functions/_shared/policy.mjs";

const migration = await readFile(new URL("../migrations/202611110001_rk800_backend.sql", import.meta.url), "utf8");
const hardeningMigration = await readFile(new URL("../migrations/202611140001_advisor_hardening.sql", import.meta.url), "utf8");
const adminUsers = await readFile(new URL("../functions/admin-users/index.ts", import.meta.url), "utf8");
const keyFunction = await readFile(new URL("../functions/groq-key/index.ts", import.meta.url), "utf8");
const commandFunction = await readFile(new URL("../functions/assistant-command/index.ts", import.meta.url), "utf8");
const analyticsFunction = await readFile(new URL("../functions/admin-analytics/index.ts", import.meta.url), "utf8");
const deleteFunction = await readFile(new URL("../functions/delete-account/index.ts", import.meta.url), "utf8");
const runtime = await readFile(new URL("../functions/_shared/runtime.ts", import.meta.url), "utf8");

test("gender allowlist is exact and DOB exists without a stored age", () => {
  assert.deepEqual(GENDERS, ["Top", "Bottom", "Gay", "Walmart Bag", "Chipkali", "Attack Helicopter"]);
  assert.match(migration, /gender in \('Top', 'Bottom', 'Gay', 'Walmart Bag', 'Chipkali', 'Attack Helicopter'\)/);
  assert.match(migration, /date_of_birth date not null/);
  assert.doesNotMatch(migration, /\bage\s+(?:integer|smallint|numeric)\b/i);
});

test("normalized owner tables have RLS and the service-only rate limiter is server-bound", () => {
  for (const table of ["profiles", "user_preferences", "assistant_settings", "assistant_history", "command_logs", "app_settings", "admin_roles", "admin_audit_logs", "groq_credentials", "command_rate_limits"]) {
    assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
  }
  assert.match(migration, /profiles_owner_select[\s\S]*?auth\.uid\(\)\)\s*=\s*user_id/);
  assert.match(migration, /consume_command_rate_limit[\s\S]*?grant execute on function public\.consume_command_rate_limit\(uuid, integer, integer\) to service_role/);
  assert.match(migration, /gender in \('Top', 'Bottom', 'Gay', 'Walmart Bag', 'Chipkali', 'Attack Helicopter'\)/);
  assert.doesNotMatch(migration, /create policy .*admin.* for all/i);
});

test("service-only tables explicitly deny browser roles and is_admin runs as invoker", () => {
  for (const table of ["admin_audit_logs", "app_settings", "command_rate_limits", "groq_credentials"]) {
    assert.match(hardeningMigration, new RegExp(`create policy ${table}_browser_deny on public\\.${table}[\\s\\S]*?to anon, authenticated using \\(false\\) with check \\(false\\)`));
  }
  assert.match(hardeningMigration, /security invoker[\s\S]*?revoke all on function public\.is_admin\(\) from public, anon, authenticated[\s\S]*?grant execute on function public\.is_admin\(\) to authenticated/);
  assert.match(hardeningMigration, /create index admin_audit_logs_actor_id_idx/);
  assert.match(hardeningMigration, /create index admin_roles_granted_by_idx/);
});

test("action parser accepts only typed actions and rejects arbitrary code or extra keys", () => {
  assert.deepEqual(Object.keys(ACTIONS), ["open_app", "open_instagram", "call_contact", "set_alarm", "open_gallery", "find_photos", "instagram_next_reel", "instagram_previous_reel", "share_current_reel", "navigate_back", "navigate_home"]);
  assert.equal(validateAction({ action: "set_alarm", arguments: { time_24h: "23:59", label: "Wake" } }).action, "set_alarm");
  assert.equal(validateAction({ action: "open_app", arguments: { app_id: "com.example.app", code: "alert(1)" } }), null);
  assert.equal(validateAction({ action: "run_code", arguments: { source: "..." } }), null);
  assert.equal(validateAction({ action: "set_alarm", arguments: { time_24h: "24:00", label: "" } }), null);
  assert.equal(validateAction({ action: "find_photos", arguments: { year: 2023, month: 13 } }), null);
  assert.equal(validateAction({ action: "navigate_home", arguments: {}, executable_code: "..." }), null);
});

test("command requests accept only transcript and UUID, within transcript limits", () => {
  const request = { request_id: "f1234567-89ab-4cde-8fab-1234567890ab", transcript: "  open Instagram  " };
  assert.deepEqual(validateCommandRequest(request), { request_id: request.request_id, transcript: "open Instagram" });
  assert.equal(validateCommandRequest({ ...request, extra: "ignored?" }), null);
  assert.equal(validateCommandRequest({ ...request, transcript: "x".repeat(2001) }), null);
  assert.equal(validateCommandRequest({ ...request, request_id: "not-a-uuid" }), null);
});

test("admin user response contains only allowed profile and verified Google fields", () => {
  const user = { id: "u1", email: "admin@example.com", email_confirmed_at: "2026-01-01T00:00:00Z", created_at: "2025-01-01T00:00:00Z", app_metadata: { provider: "google" }, password: "do-not-return", user_metadata: { private: true } };
  const result = allowlistedUser(user, { full_name: "Admin", date_of_birth: "1990-01-01" });
  assert.deepEqual(Object.keys(result), ["id", "full_name", "email", "registered_at", "email_verified", "account_status"]);
  assert.equal(result.email, user.email);
  assert.equal(Object.hasOwn(result, "password"), false);
  assert.equal(allowlistedUser({ ...user, app_metadata: { provider: "email" } }, {}).email, null);
  assert.equal(allowlistedUser({ ...user, email_confirmed_at: null }, {}).email, null);
});

test("account deletion requires fresh JWT auth_time and an explicit confirmation field", () => {
  assert.equal(isRecentAuthentication(1000, 1299), true);
  assert.equal(isRecentAuthentication(1000, 1301), false);
  assert.equal(isRecentAuthentication(1301, 1300), false);
  assert.match(deleteFunction, /recent_reauthentication_required/);
  assert.match(deleteFunction, /confirm !== "DELETE"/);
});

test("Groq configuration and required audit events use atomic service-only RPCs", () => {
  assert.match(keyFunction, /rpc\("promote_groq_credential"/);
  assert.match(keyFunction, /rpc\("select_groq_model"/);
  assert.match(migration, /create or replace function public\.promote_groq_credential[\s\S]*?insert into public\.admin_audit_logs[\s\S]*?'groq_key_replaced'/);
  assert.match(migration, /create or replace function public\.select_groq_model[\s\S]*?insert into public\.admin_audit_logs[\s\S]*?'groq_model_selected'/);
  assert.match(migration, /grant execute on function public\.promote_groq_credential\(bytea, bytea, timestamptz, uuid\) to service_role/);
  assert.match(migration, /grant execute on function public\.select_groq_model\(text, uuid\) to service_role/);
});

test("security-sensitive function source has role checks, verified Google identity, and no key response or transcript logging", () => {
  assert.match(adminUsers, /authorize\(request, true\)/);
  assert.match(runtime, /verified_google_identity_required/);
  assert.match(runtime, /!user\.email_confirmed_at/);
  assert.match(runtime, /googleIdentity/);
  assert.match(commandFunction, /consume_command_rate_limit/);
  assert.match(keyFunction, /consume_command_rate_limit/);
  assert.match(keyFunction, /p_max_requests: 20/);
  assert.match(commandFunction, /record\(auth\.service[\s\S]*?request_id/);
  assert.doesNotMatch(commandFunction, /console\.(?:log|error)\s*\(/);
  assert.doesNotMatch(keyFunction, /console\.(?:log|error)\s*\(/);
  assert.match(keyFunction, /testProvider\(candidateKey\)/);
  assert.match(keyFunction, /if \(testResult === "invalid"\)/);
  assert.match(keyFunction, /const encrypted = await encryptSecret\(candidateKey\)/);
  assert.doesNotMatch(keyFunction, /groq_key_candidates/);
  assert.doesNotMatch(migration, /groq_key_candidates/);
  assert.match(keyFunction, /body\.action === "select-model"/);
  assert.match(keyFunction, /lastTestedAt:/);
  assert.match(adminUsers, /return jsonResponse\(\{ users, total, page, pageSize \}\)/);
  assert.match(adminUsers, /input\.search/);
  assert.match(analyticsFunction, /totalUsers:/);
  assert.match(analyticsFunction, /registrationsThisPeriod:/);
  assert.match(analyticsFunction, /apiRequests:/);
  assert.match(commandFunction, /from\("assistant_history"\)/);
  assert.match(keyFunction, /ciphertext: encrypted\.ciphertext/);
  assert.match(migration, /create table public\.admin_audit_logs[\s\S]*?action_category[\s\S]*?outcome[\s\S]*?created_at/);
  assert.match(migration, /values \(null, 'account_deleted', 'succeeded'\)/);
});
