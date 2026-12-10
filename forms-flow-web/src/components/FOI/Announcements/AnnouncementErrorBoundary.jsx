import React from "react";

// Separate the optional announcement UI from the existing routed workspace.
// React reports the original render error; never show its details to users.
export default class AnnouncementErrorBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (this.props.fallback || null) : this.props.children;
  }
}

export function FOIRouteUnavailable() {
  return (
    <main className="container py-4" role="alert">
      <h2>Unable to display the FOI application</h2>
      <p>Reload this page to try again. Unsaved changes may be lost.</p>
      <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
        Reload page
      </button>
    </main>
  );
}
