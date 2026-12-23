import {
  Keycloak_Client,
  ANONYMOUS_USER
} from "../constants/constants";
import {
  setUserRole,
  setUserAuth,
  setUserToken,
  setUserDetails,
  setUserAuthorization,
} from "../actions/bpmActions";

import { push } from "connected-react-router";
import { authority, captureSession, observeSession } from "./sessionOwnership";
import {_kc} from "../constants/tenantConstant";
import {
  isMinistryLogin,
  isProcessingTeam,
  isIntakeTeam,
  isFlexTeam,
  isOITeam,
} from "../helper/FOI/helper";

const tokenRefreshInterval = 180000; // how often we should check for token expiry --> 180000 = 3 mins
const tokenUpdateThreshold = 600; // if token expires in less than 10 minutes (600 seconds), refresh token
let keycloakInitPromise;
let session;
let refreshInterval;

const providerRoles = () => _kc.resourceAccess?.[Keycloak_Client]?.roles;

const loadProfile = async () => {
  const profile = await _kc.loadUserInfo();
  if (profile.identity_provider === "idir") {
    const name = (profile.foi_preferred_username || profile.preferred_username).toLowerCase();
    profile.preferred_username = name.endsWith("@idir") ? name : name + "@idir";
  }
  return profile;
};

const initialize = async (store) => {
  session = observeSession(store, _kc, () => {
    clearInterval(refreshInterval);
    store.dispatch(setUserAuth(false));
    store.dispatch(push("/"));
  });
  const revoke = () => session.end(true);
  _kc.onAuthLogout = revoke;
  _kc.onAuthError = revoke;
  _kc.onAuthRefreshError = revoke;
  const authenticated = await _kc.init({
    onLoad: "check-sso",
    promiseType: "native",
    silentCheckSsoRedirectUri: window.location.origin + "/silent-check-sso.html",
    pkceMethod: "S256",
    checkLoginIframe: false,
  });

  if (!authenticated) {
    revoke();
    _kc.login();
    return;
  }
  if (!session.current()) return;
  const roles = providerRoles();
  if (!roles) return userLogout(store.dispatch);

  const profile = await loadProfile();
  if (!session.current()) return;
  const groups = profile.groups.map(group => group.slice(1));
  const authorized = isIntakeTeam(groups) || isFlexTeam(groups) || isProcessingTeam(groups) ||
    isOITeam(groups) || isMinistryLogin(groups);
  store.dispatch(setUserRole(roles));
  store.dispatch(setUserToken(_kc.token));
  store.dispatch(setUserDetails(profile));
  store.dispatch(setUserAuthorization(authorized));
  session.start();
  if (!session.current()) return;

  // Access tokens rotate routinely. Re-evaluate identity only on a real
  // refresh, including groups that may only be available from UserInfo.
  const principal = authority(_kc, profile, roles);
  refreshInterval = setInterval(async () => {
    const current = captureSession(store.getState);
    if (!current()) return;
    try {
      if (!await _kc.updateToken(tokenUpdateThreshold) || !current()) return;
      if (!providerRoles() || principal !== authority(_kc, profile, providerRoles())) return revoke();
      const refreshed = await loadProfile();
      if (!current()) return;
      if (!providerRoles() || principal !== authority(_kc, refreshed, providerRoles())) {
        revoke();
        return;
      }
      store.dispatch(setUserToken(_kc.token));
    } catch {
      if (current()) userLogout(store.dispatch);
    }
  }, tokenRefreshInterval);
  return _kc;
};

const initKeycloak = (store, done = () => {}) => {
  if (session && !session.current()) {
    // The adapter can only be initialized once. A new, explicit login
    // after a peer logout needs a fresh document and a fresh SSO check.
    window.location.reload();
    return;
  }
  if (!keycloakInitPromise) {
    keycloakInitPromise = initialize(store).catch(() => session.end(true));
  }
  return keycloakInitPromise.then(result => {
    if (result && session.current()) done(null, result);
  });
};

const userLogout = (dispatch) => {
  if (session) {
    if (!session.end(true)) return;
  } else {
    dispatch(setUserAuth(false));
  }
  _kc.logout();
};

const authenticateAnonymousUser = (store) => {
  const user = ANONYMOUS_USER;
  store.dispatch(setUserRole([user]));
};

const getToken = () => !session || session.current() ? _kc.token : undefined;

const UserService = { initKeycloak, userLogout, getToken, authenticateAnonymousUser };
export default UserService;
