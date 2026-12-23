import React from "react";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";

export default function QueueTabSaveNotice({ tab, retryTab, retryingTab }) {
  const visible = Boolean(retryTab || retryingTab);
  const retry = event => {
    // The retry control disappears on activation. Keep the keyboard user
    // at the selected queue, even while the network request is pending.
    const selected = document.getElementById(tab === "All" ? "teamRequests" : tab);
    selected?.focus();
    // An expanded workspace hides the queue buttons.
    if (document.activeElement !== selected) {
      event.currentTarget.closest(".foi-queue-workspace")?.querySelector('[aria-label="Expanded queue workspace"]')?.focus();
    }
    retryTab();
  };
  return <>
    <Typography role={visible ? "status" : undefined} aria-live="polite" aria-atomic="true" variant="body2"
      sx={{ color: "#805719", "&:empty": { position: "absolute" } }}>
      {visible && (retryingTab ? "Saving your queue tab…" :
        "Your queue tab could not be saved. You can keep working, but refreshing may change your tab.")}
    </Typography>
    {retryTab && <Button size="small" variant="outlined" onClick={retry}
      sx={{ color: "#38598A", borderColor: "#38598A", fontWeight: 600, textTransform: "none", minHeight: 32 }}>
      Retry saving tab
    </Button>}
  </>;
}
