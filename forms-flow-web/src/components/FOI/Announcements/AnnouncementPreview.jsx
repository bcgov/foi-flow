import React, { useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import AnnouncementBanner from "./AnnouncementBanner";
import { selectActiveAnnouncements } from "./announcementUtils";
import useEmergencyAnnouncements from "./useEmergencyAnnouncements";
import { announcementConfig } from "../../../constants/FOI/announcementConfig";
import "./announcementPreview.scss";

const HEADER_SELECTOR = ".navbar.fixed-top";
const ACTIVE_CLASS = "foi-announcement-poc-active";

export const isSupportedRoute = (pathname) =>
  pathname === "/" ||
  /^\/(?:foi|foidocument)(?:\/|$)/i.test(pathname);

const containsHeader = (node) =>
  node.nodeType === 1 &&
  (
    node.matches(HEADER_SELECTOR) ||
    Boolean(node.querySelector(HEADER_SELECTOR))
  );

const setLayoutProperty = (root, name, value) => {
  const nextValue = `${Math.max(0, Math.ceil(value))}px`;

  if (root.style.getPropertyValue(name) !== nextValue) {
    root.style.setProperty(name, nextValue);
  }
};

const AnnouncementPreview = ({ adminAnnouncements = [] }) => {
  const { pathname } = useLocation();
  const bannerRef = useRef(null);
  const [primaryExpanded, setPrimaryExpanded] = useState(true);

  const supportedRoute = isSupportedRoute(pathname);

  const emergencyAnnouncements = useEmergencyAnnouncements({
    enabled: supportedRoute,
    url: announcementConfig.emergencyUrl,
    pollMs: announcementConfig.pollMs,
  });

  const announcements = selectActiveAnnouncements({ admin: adminAnnouncements, emergency: emergencyAnnouncements }, Date.now());

  const visible =
    supportedRoute && announcements.length > 0;

  useLayoutEffect(() => {
    if (!visible) {
      return undefined;
    }

    const root = document.getElementById("app");
    const banner = bannerRef.current;

    if (!root || !banner) {
      return undefined;
    }

    let observedHeader = null;
    let frame = null;
    let resizeObserver;
    let disposed = false;

    const updateLayout = () => {
      if (disposed) {
        return;
      }

      const header = root.querySelector(HEADER_SELECTOR);

      if (resizeObserver && header !== observedHeader) {
        if (observedHeader) {
          resizeObserver.unobserve(observedHeader);
        }

        if (header) {
          resizeObserver.observe(header);
        }

        observedHeader = header;
      }

      const headerBottom = header
        ? header.getBoundingClientRect().bottom
        : 0;

      setLayoutProperty(
        root,
        "--foi-poc-header-bottom",
        headerBottom
      );

      setLayoutProperty(
        root,
        "--foi-poc-banner-height",
        banner.getBoundingClientRect().height
      );
    };

    const scheduleUpdate = () => {
      if (disposed || frame !== null) {
        return;
      }

      frame = window.requestAnimationFrame(() => {
        frame = null;
        updateLayout();
      });
    };

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(scheduleUpdate);
      resizeObserver.observe(banner);
    }

    // Authentication may insert or remove the navigation header.
    // Ignore unrelated DOM changes in grids, forms and modals.
    const mutationObserver = new MutationObserver((records) => {
      const headerChanged = records.some((record) =>
        [...record.addedNodes, ...record.removedNodes]
          .some(containsHeader)
      );

      if (headerChanged) {
        scheduleUpdate();
      }
    });

    mutationObserver.observe(root, {
      childList: true,
      subtree: true,
    });

    window.addEventListener("resize", scheduleUpdate);
    banner.addEventListener("toggle", scheduleUpdate, true);

    root.classList.add(ACTIVE_CLASS);

    updateLayout();

    return () => {
      disposed = true;

      mutationObserver.disconnect();
      resizeObserver?.disconnect();

      window.removeEventListener("resize", scheduleUpdate);
      banner.removeEventListener("toggle", scheduleUpdate, true);

      if (frame !== null) {
        window.cancelAnimationFrame(frame);
      }

      root.classList.remove(ACTIVE_CLASS);

      root.style.removeProperty("--foi-poc-header-bottom");
      root.style.removeProperty("--foi-poc-banner-height");
    };
  }, [visible, pathname]);

  if (!supportedRoute) {
    return null;
  }

  return (
    <>
      <span className="sr-only" role="status" aria-live="polite">
        {primaryExpanded && announcements[0]
          ? `${announcements[0].title}. ${announcements[0].message}`
          : ""}
      </span>

      {visible && (
        <div
          ref={bannerRef}
          className="foi-announcement-poc"
        >
          <AnnouncementBanner
            announcements={announcements}
            onPrimaryExpandedChange={setPrimaryExpanded}
          />
        </div>
      )}
    </>
  );
};

export default AnnouncementPreview;
