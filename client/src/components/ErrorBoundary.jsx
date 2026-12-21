// Shows a recovery screen instead of a blank page if rendering throws.
import { Component } from "react";

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Unexpected UI error", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="home">
        <div className="card">
          <h2>Something went wrong</h2>
          <p className="muted">The page hit an unexpected error. Reloading usually fixes it; your code is kept in the room.</p>
          <button className="primary" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </main>
    );
  }
}
