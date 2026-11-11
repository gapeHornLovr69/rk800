export const GENDERS = Object.freeze([
  "Top",
  "Bottom",
  "Gay",
  "Walmart Bag",
  "Chipkali",
  "Attack Helicopter",
]);

export const ACTIONS = Object.freeze({
  open_app: ["app_id"],
  open_instagram: [],
  call_contact: ["contact_id"],
  set_alarm: ["time_24h", "label"],
  open_gallery: [],
  find_photos: ["year", "month"],
  instagram_next_reel: [],
  instagram_previous_reel: [],
  share_current_reel: ["contact_id"],
  navigate_back: [],
  navigate_home: [],
});

const ACTION_FEATURE = Object.freeze({
  open_app: "assistant",
  open_instagram: "instagram",
  call_contact: "telephony",
  set_alarm: "alarm",
  open_gallery: "gallery",
  find_photos: "gallery",
  instagram_next_reel: "instagram",
  instagram_previous_reel: "instagram",
  share_current_reel: "instagram",
  navigate_back: "navigation",
  navigate_home: "navigation",
});

const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const hasOnlyKeys = (value, keys) => Object.keys(value).every((key) => keys.includes(key));
const isSafeIdentifier = (value) => typeof value === "string" && /^[A-Za-z0-9_.:-]{1,128}$/.test(value);

export function validateCommandRequest(value) {
  if (!isRecord(value) || !hasOnlyKeys(value, ["request_id", "transcript"])) return null;
  if (typeof value.request_id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.request_id)) return null;
  if (typeof value.transcript !== "string" || value.transcript.trim().length < 1 || value.transcript.length > 2000) return null;
  return { request_id: value.request_id, transcript: value.transcript.trim() };
}

export function validateAction(value) {
  if (!isRecord(value) || !hasOnlyKeys(value, ["action", "arguments"])) return null;
  if (typeof value.action !== "string" || !Object.hasOwn(ACTIONS, value.action)) return null;
  if (!isRecord(value.arguments)) return null;
  const required = ACTIONS[value.action];
  if (Object.keys(value.arguments).length !== required.length || !hasOnlyKeys(value.arguments, required)) return null;

  const a = value.arguments;
  switch (value.action) {
    case "open_app":
      if (!isSafeIdentifier(a.app_id)) return null;
      break;
    case "call_contact":
    case "share_current_reel":
      if (!isSafeIdentifier(a.contact_id)) return null;
      break;
    case "set_alarm":
      if (typeof a.time_24h !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(a.time_24h)) return null;
      if (typeof a.label !== "string" || a.label.length > 80 || /[\u0000-\u001f]/.test(a.label)) return null;
      break;
    case "find_photos":
      if (!Number.isInteger(a.year) || a.year < 1900 || a.year > 2200 || !Number.isInteger(a.month) || a.month < 1 || a.month > 12) return null;
      break;
  }
  return { action: value.action, arguments: a, feature: ACTION_FEATURE[value.action] };
}

export function allowlistedUser(user, profile) {
  const confirmed = Boolean(user?.email_confirmed_at);
  const googleVerified = user?.app_metadata?.provider === "google" || user?.app_metadata?.providers?.includes("google");
  const currentlyBanned = user?.banned_until && new Date(user.banned_until).getTime() > Date.now();
  return {
    id: user.id,
    full_name: typeof profile?.full_name === "string" ? profile.full_name : null,
    email: confirmed && googleVerified ? user.email : null,
    registered_at: user.created_at,
    email_verified: confirmed && googleVerified,
    account_status: user.deleted_at ? "deleted" : currentlyBanned ? "suspended" : "active",
  };
}

export function isRecentAuthentication(authTimeSeconds, nowSeconds, maxAgeSeconds = 300) {
  return Number.isInteger(authTimeSeconds) && authTimeSeconds > 0 && authTimeSeconds <= nowSeconds && nowSeconds - authTimeSeconds <= maxAgeSeconds;
}
