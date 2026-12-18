import React from "react";
import { useSelector } from "react-redux";
import { useLocation } from "react-router-dom";
import AnnouncementPreview, { isSupportedRoute } from "./AnnouncementPreview";
import { announcementSessionScope } from "./adminAnnouncementFeed";
import useAdminAnnouncements from "./useAdminAnnouncements";
import { announcementConfig } from "../../../constants/FOI/announcementConfig";

// Mounted outside the authentication-specific routes in FOIBaseRouting.
// The emergency poll remains mounted independently of authenticated state.
export default function AnnouncementDelivery() {
  const { pathname } = useLocation();
  const authenticated = useSelector(state => state.user.isAuthenticated);
  const authorized = useSelector(state => state.user.isAuthorized);
  const user = useSelector(state => state.user.userDetail);
  const scope = isSupportedRoute(pathname)
    ? announcementSessionScope(authenticated, authorized, user) : null;
  const adminAnnouncements = useAdminAnnouncements(scope, { pollMs: announcementConfig.pollMs });
  return <AnnouncementPreview adminAnnouncements={adminAnnouncements} />;
}
