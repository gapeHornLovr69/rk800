import { allowlistedUser } from "../_shared/policy.mjs";
import { authorize, jsonResponse, safeMethod, writeAudit } from "../_shared/runtime.ts";

const MAX_SEARCH_PAGES = 100;
const MAX_PAGE_SIZE = 100;

async function listAuthPage(service: any, page: number, pageSize: number) {
  const { data, error } = await service.auth.admin.listUsers({ page, perPage: pageSize });
  if (error || !data) return null;
  const ids = data.users.map((user: any) => user.id);
  const { data: profiles, error: profileError } = ids.length
    ? await service.from("profiles").select("user_id,full_name").in("user_id", ids)
    : { data: [], error: null };
  if (profileError) return null;
  const profileById = new Map((profiles ?? []).map((profile: any) => [profile.user_id, profile]));
  return { rawCount: data.users.length, users: data.users
    .filter((user: any) => profileById.has(user.id))
    .map((user: any) => {
      const profile = profileById.get(user.id);
      const approved = allowlistedUser(user, profile);
      return {
        id: approved.id,
        full_name: approved.full_name,
        email: approved.email,
        created_at: approved.registered_at,
        status: approved.account_status,
        email_verified: approved.email_verified,
      };
    }) };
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
  if (!body || typeof body !== "object" || Array.isArray(body)) return jsonResponse({ error: "invalid_request" }, 400);
  const input = body as Record<string, unknown>;
  if (Object.keys(input).some((key) => !["page", "pageSize", "search"].includes(key))) return jsonResponse({ error: "invalid_request" }, 400);
  const page = input.page === undefined ? 1 : input.page;
  const pageSize = input.pageSize === undefined ? 50 : input.pageSize;
  const search = input.search === undefined ? "" : input.search;
  if (!Number.isInteger(page) || (page as number) < 1 || (page as number) > 10000 ||
      !Number.isInteger(pageSize) || (pageSize as number) < 1 || (pageSize as number) > MAX_PAGE_SIZE ||
      typeof search !== "string" || search.length > 120) {
    return jsonResponse({ error: "invalid_pagination_or_search" }, 400);
  }

  try {
    let users: Array<Record<string, unknown>> = [];
    let total: number;
    const needle = (search as string).trim().toLocaleLowerCase();
    if (!needle) {
      const [{ data: pageUsers, error: pageError }, { count, error: countError }] = await Promise.all([
        auth.service.auth.admin.listUsers({ page: page as number, perPage: pageSize as number }),
        auth.service.from("profiles").select("user_id", { count: "exact", head: true }),
      ]);
      if (pageError || countError || !pageUsers) return jsonResponse({ error: "user_listing_unavailable" }, 502);
      const ids = pageUsers.users.map((user) => user.id);
      const { data: profiles, error: profilesError } = ids.length
        ? await auth.service.from("profiles").select("user_id,full_name").in("user_id", ids)
        : { data: [], error: null };
      if (profilesError) return jsonResponse({ error: "user_listing_unavailable" }, 502);
      const profileById = new Map((profiles ?? []).map((profile) => [profile.user_id, profile]));
      users = pageUsers.users.filter((user) => profileById.has(user.id)).map((user) => {
        const approved = allowlistedUser(user, profileById.get(user.id));
        return { id: approved.id, full_name: approved.full_name, email: approved.email, created_at: approved.registered_at, status: approved.account_status, email_verified: approved.email_verified };
      });
      total = count ?? 0;
    } else {
      const matches: Array<Record<string, unknown>> = [];
      let finished = false;
      for (let scanPage = 1; scanPage <= MAX_SEARCH_PAGES; scanPage++) {
        const pageResult = await listAuthPage(auth.service, scanPage, MAX_PAGE_SIZE);
        if (!pageResult) return jsonResponse({ error: "user_listing_unavailable" }, 502);
        matches.push(...pageResult.users.filter((user: { full_name: string | null; email: string | null }) =>
          String(user.full_name ?? "").toLocaleLowerCase().includes(needle) ||
          String(user.email ?? "").toLocaleLowerCase().includes(needle),
        ));
        if (pageResult.rawCount < MAX_PAGE_SIZE) {
          finished = true;
          break;
        }
      }
      if (!finished) return jsonResponse({ error: "search_scope_exceeded" }, 413);
      total = matches.length;
      const start = ((page as number) - 1) * (pageSize as number);
      users = matches.slice(start, start + (pageSize as number));
    }

    const audited = await writeAudit(auth.service, auth.user.id, "users_listed", "succeeded");
    if (!audited) return jsonResponse({ error: "audit_unavailable" }, 503);
    return jsonResponse({ users, total, page, pageSize });
  } catch {
    return jsonResponse({ error: "user_listing_unavailable" }, 502);
  }
});
