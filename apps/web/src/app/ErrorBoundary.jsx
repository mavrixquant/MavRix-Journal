import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, info: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary]', error, info);
    this.setState({ info });
  }

  handleReload = () => {
    window.location.reload();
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
            Runtime error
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
            Something broke while rendering.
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
            This usually means a lazy-loaded chunk failed to load, or a module
            threw at import time. The exact error is below — copy it if you need
            help debugging.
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
{import.meta.env.PROD
  ? 'A production error occurred. Please reload the page or contact support if the issue persists.'
  : String(error?.stack || error?.message || error)}
{info?.componentStack && !import.meta.env.PROD ? `\n\nComponent stack:${info.componentStack}` : ''}
          </pre>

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
              boxShadow:
                '0 10px 30px -8px color-mix(in srgb, var(--accent) 55%, transparent), inset 0 1px 0 rgba(255,255,255,.4)',
            }}
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}