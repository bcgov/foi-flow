import SHA256 from "crypto-js/sha256";

// The shared value is a revocable generation, never a credential. Bind it to
// the SSO session + permissions so opening another tab can safely reuse it.
// A new generation on logout/re-entry defeats an old same-account callback.
const key = "foi.session";
let active;
const read = () => {
  try { return localStorage.getItem(key); } catch { return undefined; }
};
export const hasBrowserSession = () => !active?.ended && Boolean(read());

function clearTabCache() {
  for (const name of Object.keys(sessionStorage)) {
    if ([key, "assignmentOwner", "fullnameTeamList", "fullnameList", "foicommentcategory"].includes(name) ||
        name.endsWith("AssignToList") || name.endsWith("TagList")) sessionStorage.removeItem(name);
  }
}

const ordered = values => Array.isArray(values) ? [...values].sort() : values;

export const authority = (kc, detail, roles) => {
  // Flask reads the top-level role and groups independently of client
  // roles and UserInfo. Check those claims before waiting for UserInfo.
  const token = kc.tokenParsed || {};
  return JSON.stringify([
    token.sid ?? kc.sessionId ?? token.session_state,
    token.sub, token.identity_provider, token.preferred_username, token.foi_preferred_username,
    ordered(token.role), ordered(token.groups),
    detail.sub, detail.preferred_username, ordered(detail.groups), ordered(roles)
  ]);
};

// Capture the existing store generation even for work that outlives its
// component. Never let an obsolete 401 retire a replacement session.
export function captureSession(getState = active?.getState) {
  const session = getState?.()?.foiRequests?.queueSession;
  const owner = active;
  return (error) => owner === active &&
    getState?.()?.foiRequests?.queueSession === session && (!owner || owner.current(error));
}

export function observeSession(store, kc, onEnd) {
  let marker = read();
  let joining = false;
  let unsubscribe;
  let channel;
  let generation;
  const owner = { current, end, getState: store.getState, ended: false };
  active = owner;

  function end(publish = false, notify = true) {
    if (owner.ended) return false;
    const stored = read();
    const canSignOut = stored === undefined || stored === marker;
    owner.ended = true;
    unsubscribe?.();
    for (const event of ["storage", "focus", "pageshow"]) window.removeEventListener(event, check);
    document.removeEventListener("visibilitychange", check);
    if (publish && marker && canSignOut) {
      if (stored === marker) {
        try { localStorage.removeItem(key); } catch { /* allow a matching peer to remove it */ }
      }
      if (notify) channel?.postMessage(marker.split(".")[0]);
    }
    channel?.close();
    try { clearTabCache(); } catch { /* browser storage disabled */ }
    onEnd();
    return canSignOut;
  }

  function current(error) {
    if (owner.ended) return false;
    const denied = [401, 403].includes(error?.response?.status);
    const stored = read();
    // Two same-session tabs can initialize concurrently on an empty origin.
    // Only the first marker can be joined, subject to the profile check below.
    if (marker === null && stored && generation === undefined) {
      joining = true;
      marker = stored;
    }
    if (marker === undefined || marker !== stored) end();
    else if (denied || (generation !== undefined && kc.authenticated === false) || (kc.tokenParsed?.exp &&
      kc.tokenParsed.exp + (kc.timeSkew || 0) <= Date.now() / 1000)) end(true);
    return !owner.ended;
  }

  function check() { current(); }

  function bind() {
    if (!current()) return;
    const { user, foiRequests } = store.getState();
    const context = authority(kc, user.userDetail, user.roles);
    const fingerprint = nonce => nonce + "." + SHA256(nonce + context);
    const nonce = marker?.split(".")[0];
    const same = nonce && marker === fingerprint(nonce);
    if (joining && !same) return end();
    joining = false;
    try {
      localStorage.removeItem("authToken"); // Remove the legacy login hint.
      if (!same || generation !== undefined) {
        const next = fingerprint(Date.now() + "-" + Math.random().toString(36).slice(2));
        localStorage.setItem(key, next);
        if (marker) channel?.postMessage(nonce);
        marker = next;
      }
      if (sessionStorage.getItem(key) !== marker) {
        clearTabCache();
        sessionStorage.setItem(key, marker);
      }
    } catch {
      end();
      return;
    }
    generation = foiRequests.queueSession;
  }

  try {
    channel = new window.BroadcastChannel(key);
    // A sender with blocked storage cannot remove the shared marker itself.
    // Retire that exact generation on behalf of suspended peers, without echoing.
    channel.onmessage = event => { if (marker && event.data === marker.split(".")[0]) end(true, false); };
  } catch { /* storage events and synchronous checks also work without a channel */ }
  for (const event of ["storage", "focus", "pageshow"]) window.addEventListener(event, check);
  document.addEventListener("visibilitychange", check);

  function start() {
    bind();
    if (owner.ended) return;
    unsubscribe = store.subscribe(() => {
      const { user, foiRequests } = store.getState();
      if (generation === foiRequests.queueSession) return;
      if (!user.isAuthenticated || !user.isAuthorized) end(true);
      else bind();
    });
  }
  return { current, end, start };
}
