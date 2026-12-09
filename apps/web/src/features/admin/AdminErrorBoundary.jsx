import { Component } from 'react';

/**
 * Error boundary scoped to the admin panel.
 *
 * If AdminLayout or any admin page throws during render, this catches it and
 * shows a specific, actionable error — instead of the page silently going
 * blank or falling through to the app-wide ErrorBoundary.
 *
 * Why we need this in addition to the root ErrorBoundary:
 *   - The root boundary shows a generic "Something broke" for the whole app.
 *   - An admin-scoped one keeps the user oriented (they were in /admin) and
 *     offers a clear "Go to Journal" escape hatch.
 *   - It logs the error to console with full details so prod issues are
 *     debuggable without a local repro.
 */
export default class AdminErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, info: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[AdminErrorBoundary] caught render error:', error);
    console.error('[AdminErrorBoundary] component stack:', info?.componentStack);
    this.setState({ info });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleBack = () => {
    window.location.href = '/journal';
  };

  render() {
    const { error, info } = this.state;
    if (!error) return this.props.children;

    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          background: '#060709',
          color: '#EEF0F5',
          fontFamily: "var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif)",
        }}
      >
        <div
          style={{
            maxWidth: 640,
            width: '100%',
            background:
              'linear-gradient(180deg, rgba(21,24,32,.9), rgba(12,14,19,.84))',
            border: '1px solid rgba(244,88,102,.35)',
            borderRadius: 16,
            padding: '28px 28px 24px',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,.06), 0 40px 100px -40px rgba(0,0,0,.92)',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)",
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: '.18em',
              textTransform: 'uppercase',
              color: '#F45866',
              marginBottom: 12,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: '#F45866',
                boxShadow: '0 0 10px #F45866',
              }}
            />
            Admin panel error
          </div>

          <h1
            style={{
              margin: '0 0 8px',
              fontFamily: "var(--font-display, 'Outfit', sans-serif)",
              fontSize: '1.35rem',
              fontWeight: 700,
              letterSpacing: '-.02em',
            }}
          >
            The admin panel crashed while rendering.
          </h1>

          <p
            style={{
              margin: '0 0 20px',
              fontSize: 13,
              lineHeight: 1.7,
              color: '#949CAB',
              fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)",
            }}
          >
            Copy the error below if you need help debugging, then reload. The
            issue is isolated to /admin — the rest of the app still works.
          </p>

          <pre
            style={{
              margin: '0 0 20px',
              padding: 14,
              background: 'rgba(0,0,0,.4)',
              border: '1px solid rgba(255,255,255,.08)',
              borderRadius: 10,
              fontSize: 11.5,
              lineHeight: 1.55,
              color: '#FF9EA7',
              fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)",
              overflowX: 'auto',
              maxHeight: 240,
            }}
          >
{String(error?.stack || error?.message || error)}
{info?.componentStack ? `\n\nComponent stack:${info.componentStack}` : ''}
          </pre>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                padding: '10px 18px',
                borderRadius: 10,
                border: 'none',
                background: 'linear-gradient(135deg, var(--accent), var(--accent-2))',
                color: '#090B0F',
                fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)",
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '.02em',
                cursor: 'pointer',
              }}
            >
              Reload page
            </button>
            <button
              type="button"
              onClick={this.handleBack}
              style={{
                padding: '10px 18px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,.14)',
                background: 'rgba(255,255,255,.03)',
                color: '#949CAB',
                fontFamily: "var(--font-mono, 'JetBrains Mono', monospace)",
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: '.02em',
                cursor: 'pointer',
              }}
            >
              Go to Journal
            </button>
          </div>
        </div>
      </div>
    );
  }
}