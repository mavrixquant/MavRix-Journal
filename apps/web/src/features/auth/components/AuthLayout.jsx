import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import AuthBackground from '@/shared/components/AuthBackground';
import navLogo from '@/assets/navLOGO.png';


const S = {
  wrapper: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    padding: '32px 16px',
    position: 'relative',
    overflowY: 'auto',
    color: '#F2F4F8',
    fontFamily: "var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif)",
    WebkitFontSmoothing: 'antialiased',
    background:
      'radial-gradient(900px 520px at 15% -5%, color-mix(in srgb, var(--accent) 10%, transparent), transparent 60%),' +
      'radial-gradient(800px 500px at 88% 8%, rgba(46,216,230,.055), transparent 60%),' +
      'linear-gradient(180deg, #060709 0%, #0A0B0E 45%, #060709 100%)',
  },
  gridOverlay: {
    position: 'absolute',
    inset: 0,
    pointerEvents: 'none',
    backgroundImage:
      'linear-gradient(rgba(255,255,255,.024) 1px, transparent 1px),' +
      'linear-gradient(90deg, rgba(255,255,255,.024) 1px, transparent 1px)',
    backgroundSize: '72px 72px',
    WebkitMaskImage:
      'radial-gradient(ellipse 80% 55% at 50% 0%, black 30%, transparent 78%)',
    maskImage:
      'radial-gradient(ellipse 80% 55% at 50% 0%, black 30%, transparent 78%)',
  },
  backLink: {
    position: 'absolute',
    top: 24,
    left: 24,
    zIndex: 20,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 14px',
    borderRadius: 9,
    border: '1px solid rgba(255,255,255,.09)',
    background: 'rgba(16,18,23,.78)',
    backdropFilter: 'blur(10px)',
    color: '#9098A9',
    textDecoration: 'none',
    fontFamily: "var(--font-mono, 'JetBrains Mono', ui-monospace, monospace)",
    fontSize: 'calc(11.5px * var(--font-scale, 1))',
    fontWeight: 600,
    letterSpacing: '.02em',
    transition: 'all .18s cubic-bezier(0.16, 1, 0.3, 1)',
  },
  card: {
    position: 'relative',
    width: '100%',
    maxWidth: 440,
    background:
      'linear-gradient(180deg, rgba(21,24,32,.88), rgba(13,15,20,.84))',
    backdropFilter: 'blur(20px) saturate(140%)',
    WebkitBackdropFilter: 'blur(20px) saturate(140%)',
    border: '1px solid rgba(255,255,255,.09)',
    borderRadius: 18,
    padding: '38px 32px 30px',
    boxShadow:
      '0 40px 100px -40px rgba(0,0,0,.92),' +
      '0 0 0 1px color-mix(in srgb, var(--accent) 10%, transparent),' +
      'inset 0 1px 0 rgba(255,255,255,.05)',
    zIndex: 10,
    animation: 'authIn .45s cubic-bezier(0.16, 1, 0.3, 1)',
    overflow: 'hidden',
  },
  cardStripe: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    height: 2,
    background:
      'linear-gradient(90deg, transparent, var(--accent), var(--accent-2), var(--accent), transparent)',
    backgroundSize: '200% 100%',
    animation: 'authGrad 4s linear infinite',
  },
  head: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    textAlign: 'center',
    marginBottom: 26,
  },
  logoLink: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    lineHeight: 0,
  },
  logo: { height: 42, width: 'auto', display: 'block' },
  eyebrow: {
    fontFamily: "var(--font-mono, 'JetBrains Mono', ui-monospace, monospace)",
    fontSize: 'calc(10px * var(--font-scale, 1))',
    fontWeight: 700,
    letterSpacing: '.18em',
    textTransform: 'uppercase',
    color: 'var(--accent)',
    marginBottom: 8,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
  },
  eyebrowRule: { width: 12, height: 1, background: 'color-mix(in srgb, var(--accent) 32%, transparent)' },
  title: {
    fontFamily: "var(--font-display, 'Outfit', ui-sans-serif, system-ui, sans-serif)",
    fontSize: '1.75rem',
    fontWeight: 700,
    margin: '0 0 8px',
    letterSpacing: '-.025em',
    color: '#F2F4F8',
    lineHeight: 1.15,
  },
  sub: {
    color: '#9098A9',
    fontSize: 'calc(13px * var(--font-scale, 1))',
    margin: 0,
    lineHeight: 1.55,
    fontFamily: "var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, sans-serif)",
  },
  footer: {
    textAlign: 'center',
    marginTop: 22,
    fontSize: 'calc(12.5px * var(--font-scale, 1))',
    color: '#9098A9',
    fontFamily: "var(--font-sans, 'Plus Jakarta Sans', ui-sans-serif, sans-serif)",
  },
  footerLink: {
    color: 'var(--accent)',
    textDecoration: 'none',
    fontWeight: 700,
    marginLeft: 4,
  },
};

const CSS = `
  @keyframes authIn {
    from { opacity: 0; transform: translateY(14px) scale(.985); }
    to   { opacity: 1; transform: none; }
  }
  @keyframes authGrad {
    0%   { background-position: 0% 50%; }
    100% { background-position: 200% 50%; }
  }

  .auth-particles {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    opacity: .68;
  }

  .auth-form-input {
    width: 100%;
    background: #0A0B0E;
    border: 1px solid rgba(255,255,255,.11);
    border-radius: 10px;
    padding: 13px 16px;
    color: #F2F4F8;
    font-size: calc(13.5px * var(--font-scale, 1));
    font-family: var(--font-mono, 'JetBrains Mono', ui-monospace, monospace);
    line-height: 20px;
    outline: none;
    box-sizing: border-box;
    transition: all .18s cubic-bezier(0.16, 1, 0.3, 1);
  }
  .auth-form-input.has-icon { padding-left: 44px; }
  .auth-form-input.has-trail { padding-right: 44px; }
  .auth-form-input::placeholder { color: #596173; }
  .auth-form-input:hover { border-color: rgba(255,255,255,.22); }
  .auth-form-input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent);
    background: #0D0F14;
  }
  .auth-form-input[data-invalid="true"] {
    border-color: rgba(244,88,102,.65);
    box-shadow: 0 0 0 3px rgba(244,88,102,.12);
  }

  .auth-form-input:-webkit-autofill,
  .auth-form-input:-webkit-autofill:hover,
  .auth-form-input:-webkit-autofill:focus {
    -webkit-box-shadow: 0 0 0 1000px #0D0F14 inset;
    -webkit-text-fill-color: #F2F4F8;
    caret-color: #F2F4F8;
    transition: background-color 9999s ease-out 0s;
  }

  :root[data-density="compact"] .auth-card {
    padding: 28px 24px 22px !important;
  }
  :root[data-density="compact"] .auth-back-link {
    padding: 6px 11px !important;
  }
  :root[data-density="compact"] .auth-form-input {
    padding: 10px 13px;
  }
  :root[data-density="compact"] .auth-form-input.has-icon { padding-left: 38px; }
  :root[data-density="compact"] .auth-form-input.has-trail { padding-right: 38px; }

  :root[data-motion="reduced"] .auth-card,
  :root[data-motion="reduced"] .auth-card-stripe {
    animation: none !important;
  }
  :root[data-motion="reduced"] .auth-back-link,
  :root[data-motion="reduced"] .auth-form-input {
    transition: none !important;
  }
  @media (prefers-reduced-motion: reduce) {
    :root:not([data-reduce-motion="off"]) .auth-card,
    :root:not([data-reduce-motion="off"]) .auth-card-stripe {
      animation: none !important;
    }
    :root:not([data-reduce-motion="off"]) .auth-back-link,
    :root:not([data-reduce-motion="off"]) .auth-form-input {
      transition: none !important;
    }
  }
`;

export default function AuthLayout({
  eyebrow = 'Welcome',
  title,
  subtitle,
  children,
  footer,
  footerLinkText,
  footerLinkTo,
  cardMaxWidth = 440,
  showBackLink = true,
  backTo = '/',
  backLabel = 'Back to home',
}) {
  return (
    <div style={S.wrapper}>
      <style>{CSS}</style>
      <div style={S.gridOverlay} aria-hidden />
      <AuthBackground />

      {showBackLink && (
        <Link
          to={backTo}
          className="auth-back-link"
          style={S.backLink}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = 'var(--accent)';
            e.currentTarget.style.borderColor = 'color-mix(in srgb, var(--accent) 28%, transparent)';
            e.currentTarget.style.background = 'color-mix(in srgb, var(--accent) 7%, transparent)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = '#9098A9';
            e.currentTarget.style.borderColor = 'rgba(255,255,255,.09)';
            e.currentTarget.style.background = 'rgba(16,18,23,.78)';
          }}
        >
          <ArrowLeft size={14} />
          {backLabel}
        </Link>
      )}

      <div className="auth-card" style={{ ...S.card, maxWidth: cardMaxWidth }}>
        <div className="auth-card-stripe" style={S.cardStripe} aria-hidden />

        <div style={S.head}>
          <Link to="/" style={S.logoLink}>
            <img src={navLogo} alt="Mavrix" style={S.logo} />
          </Link>

          <div style={S.eyebrow}>
            <span style={S.eyebrowRule} />
            {eyebrow}
            <span style={S.eyebrowRule} />
          </div>

          <h1 style={S.title}>{title}</h1>
          {subtitle && <p style={S.sub}>{subtitle}</p>}
        </div>

        {children}

        {footer && (
          <div style={S.footer}>
            {footer}
            {footerLinkTo && (
              <Link
                to={footerLinkTo}
                style={S.footerLink}
                onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--accent-2)')}
                onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--accent)')}
              >
                {footerLinkText}
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
}