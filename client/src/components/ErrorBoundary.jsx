import { Component } from 'react';

export default class ErrorBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error('UI error:', error.message); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="splash" role="alert">
        <div className="card" style={{ maxWidth: 440 }}>
          <h2>Something went wrong</h2>
          <p className="muted">The page hit an unexpected error. Your saved data is safe.</p>
          <button className="btn primary" onClick={() => { window.location.href = '/dashboard'; }}>Return to Dashboard</button>
        </div>
      </div>
    );
  }
}
