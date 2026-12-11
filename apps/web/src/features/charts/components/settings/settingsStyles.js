// Styles for the drawing / indicator settings dialogs. Prefixed `cs-` (chart settings).
export const SETTINGS_CSS = `
  .cs-overlay { position: fixed; inset: 0; z-index: 3200; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(4,6,9,.64); backdrop-filter: blur(6px); }
  .cs-dialog { --cs-ink: #EEF0F5; --cs-ink-2: #949CAB; --cs-ink-3: #5B6474; --cs-line: rgba(255,255,255,.08); --cs-line-2: rgba(255,255,255,.14);
    width: min(440px, 100%); max-height: min(640px, 92dvh); display: flex; flex-direction: column; border-radius: 14px; background: #101217; border: 1px solid var(--cs-line-2); box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 40px 90px -30px rgba(0,0,0,.95); color: var(--cs-ink); font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif); overflow: hidden; }
  .cs-head { display: flex; align-items: center; gap: 12px; padding: 16px 16px 12px; background: linear-gradient(180deg, rgba(255,255,255,.035), transparent); }
  .cs-titles { flex: 1; min-width: 0; }
  .cs-head h2 { margin: 0; font: 700 calc(15px * var(--font-scale, 1)) var(--font-display, 'Outfit', system-ui, sans-serif); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cs-head p { margin: 2px 0 0; font: 500 calc(11px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; color: var(--cs-ink-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cs-head .cs-dot { width: 12px; height: 12px; border-radius: 4px; flex: 0 0 auto; box-shadow: 0 0 0 3px rgba(255,255,255,.06), 0 0 14px -2px currentColor; }
  .cs-x { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; border: 1px solid var(--cs-line); background: transparent; color: var(--cs-ink-2); cursor: pointer; }
  .cs-x:hover { color: var(--cs-ink); border-color: var(--cs-line-2); }
  .cs-tabs { display: flex; gap: 2px; padding: 0 12px; border-bottom: 1px solid var(--cs-line); }
  .cs-tabs button { position: relative; height: 34px; padding: 0 12px; border: 0; background: transparent; color: var(--cs-ink-2); font: 600 calc(12px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; cursor: pointer; }
  .cs-tabs button:hover { color: var(--cs-ink); }
  .cs-tabs button.is-on { color: var(--accent); }
  .cs-tabs button.is-on::after { content: ''; position: absolute; left: 8px; right: 8px; bottom: -1px; height: 2px; border-radius: 2px; background: var(--accent); }
  .cs-body { padding: 14px 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.12) transparent; }
  .cs-foot { display: flex; align-items: center; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--cs-line); background: rgba(0,0,0,.16); flex-wrap: wrap; }
  .cs-grow { flex: 1; }
  .cs-btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: 9px; border: 1px solid var(--cs-line-2); background: transparent; color: var(--cs-ink-2); font: 600 calc(11.5px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; cursor: pointer; white-space: nowrap; transition: all .15s; }
  .cs-btn:hover:not(:disabled) { color: var(--cs-ink); border-color: rgba(255,255,255,.3); }
  .cs-btn:disabled { opacity: .4; cursor: not-allowed; }
  .cs-btn.is-primary { background: var(--accent); border-color: var(--accent); color: #060709; font-weight: 700; }
  .cs-btn.is-primary:hover:not(:disabled) { filter: brightness(1.1); color: #060709; }
  .cs-btn.is-danger:hover:not(:disabled) { color: #F45866; border-color: rgba(244,88,102,.5); }
  .cs-btn:focus-visible, .cs-x:focus-visible, .cs-tabs button:focus-visible, .cs-sw:focus-visible, .cs-seg button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }

  .cs-row { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 10px; align-items: center; min-height: 32px; padding: 1px 0; }
  .cs-row > label, .cs-row > .cs-lbl { font: 500 calc(12px * var(--font-scale, 1)) var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif); color: var(--cs-ink-2); }
  .cs-row.is-check { grid-template-columns: 1fr; }
  .cs-sect { margin: 6px 0 -2px; font: 700 calc(10px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; letter-spacing: .14em; text-transform: uppercase; color: var(--cs-ink-3); }
  .cs-note { margin: 0; font-size: calc(11.5px * var(--font-scale, 1)); line-height: 1.5; color: var(--cs-ink-3); }
  .cs-input { width: 100%; box-sizing: border-box; height: 30px; padding: 0 9px; border-radius: 8px; border: 1px solid rgba(255,255,255,.12); background: rgba(11,13,18,.68); color: var(--cs-ink); font: 500 calc(12px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; outline: none; color-scheme: dark; }
  .cs-input:focus { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); }
  .cs-check { display: inline-flex; align-items: center; gap: 9px; font: 500 calc(12px * var(--font-scale, 1)) var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif); color: var(--cs-ink); cursor: pointer; }
  .cs-check input { width: 15px; height: 15px; accent-color: var(--accent); cursor: pointer; }
  .cs-range { display: flex; align-items: center; gap: 10px; }
  .cs-range input[type=range] { flex: 1; accent-color: var(--accent); }
  .cs-range output { min-width: 40px; text-align: right; font: 600 calc(11.5px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; color: var(--cs-ink); }

  .cs-colors-legacy { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
  .cs-sw { width: 20px; height: 20px; border-radius: 6px; border: 2px solid transparent; cursor: pointer; padding: 0; box-shadow: inset 0 0 0 1px rgba(255,255,255,.18); }
  .cs-sw.is-on { border-color: #fff; }
  .cs-custom { position: relative; width: 26px; height: 20px; border-radius: 6px; overflow: hidden; border: 1px dashed rgba(255,255,255,.35); display: inline-grid; place-items: center; font-size: calc(12px * var(--font-scale, 1)); color: var(--cs-ink-2); }
  .cs-custom input { position: absolute; inset: -6px; width: 44px; height: 36px; opacity: 0; cursor: pointer; }
  .cs-seg { display: inline-flex; padding: 2px; gap: 2px; border-radius: 9px; background: rgba(255,255,255,.04); border: 1px solid var(--cs-line); }
  .cs-seg button { min-width: 34px; height: 24px; padding: 0 9px; border: 0; border-radius: 7px; background: transparent; color: var(--cs-ink-2); font: 600 calc(11px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; cursor: pointer; display: inline-grid; place-items: center; }
  .cs-seg button:hover { color: var(--cs-ink); }
  .cs-seg button.is-on { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--accent); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent) 35%, transparent); }
  .cs-seg svg { display: block; }

  .cs-lines { display: flex; flex-direction: column; gap: 10px; }
  .cs-line { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: 11px; background: rgba(255,255,255,.028); border: 1px solid var(--cs-line); }
  .cs-line-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .cs-line.is-off { opacity: .55; }

  .cs-levels { display: flex; flex-direction: column; gap: 4px; }
  .cs-level { display: grid; grid-template-columns: 20px 62px minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 4px 2px; }
  .cs-level.is-off { opacity: .5; }
  .cs-level b { font: 600 calc(12px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; }
  .cs-level input[type=checkbox] { accent-color: var(--accent); width: 15px; height: 15px; }

  :root[data-density="compact"] .cs-head { padding: 12px 14px 9px; gap: 8px; }
  :root[data-density="compact"] .cs-body { padding: 10px 14px; gap: 8px; }
  :root[data-density="compact"] .cs-foot { padding: 9px 14px; }
  :root[data-density="compact"] .cs-btn { height: 28px; padding: 0 10px; }
  :root[data-density="compact"] .cs-row { min-height: 28px; gap: 8px; }
  :root[data-density="compact"] .cs-input { height: 26px; }
  :root[data-density="compact"] .cs-line { padding: 8px 10px; gap: 6px; }

  @media (max-width: 480px) { .cs-row { grid-template-columns: 1fr; gap: 4px; } }
  :root[data-motion="reduced"] .cs-btn { transition: none; }
  @media (prefers-reduced-motion: reduce) { :root:not([data-reduce-motion="off"]) .cs-btn { transition: none; } }

  /* ---------- colour palette ---------- */
  .cs-trigger { display: inline-flex; align-items: center; gap: 8px; height: 30px; padding: 0 9px 0 5px; border-radius: 9px; border: 1px solid rgba(255,255,255,.14); background: rgba(11,13,18,.68); color: #EEF0F5; font: 600 calc(11.5px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; cursor: pointer; transition: border-color .15s, background .15s; }
  .cs-trigger:hover { border-color: rgba(255,255,255,.3); background: rgba(255,255,255,.04); }
  .cs-trigger[aria-expanded="true"] { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); }
  .cs-trigger.is-compact { padding: 0 5px; }
  .cs-trigger:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .cs-chip { display: block; width: 20px; height: 20px; border-radius: 6px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.22);
    background: linear-gradient(var(--c), var(--c)) , repeating-conic-gradient(#3a4252 0% 25%, #252b38 0% 50%) 50% / 8px 8px; background-blend-mode: normal; opacity: var(--a, 1); }
  .cs-palette { position: fixed; z-index: 3400; padding: 12px; border-radius: 14px; background: #101217; border: 1px solid rgba(255,255,255,.16); box-shadow: inset 0 1px 0 rgba(255,255,255,.06), 0 28px 70px -18px rgba(0,0,0,.95), 0 0 0 1px rgba(0,0,0,.4); color: #EEF0F5; font-family: var(--font-sans, 'Plus Jakarta Sans', system-ui, sans-serif); box-sizing: border-box; }
  .cs-pal-title { margin: 10px 0 6px; font: 700 calc(9.5px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; letter-spacing: .14em; text-transform: uppercase; color: #5B6474; }
  .cs-pal-title:first-child { margin-top: 0; }
  .cs-pal-grid { display: grid; grid-template-columns: repeat(10, 1fr); gap: 4px; }
  .cs-pal-sw { position: relative; aspect-ratio: 1; min-width: 0; padding: 0; border-radius: 6px; border: 0; cursor: pointer; display: grid; place-items: center; box-shadow: inset 0 0 0 1px rgba(255,255,255,.16); transition: transform .08s; }
  .cs-pal-sw:hover { transform: scale(1.18); z-index: 1; box-shadow: inset 0 0 0 1px rgba(255,255,255,.5), 0 4px 10px -2px rgba(0,0,0,.6); }
  .cs-pal-sw.is-on { box-shadow: 0 0 0 2px #101217, 0 0 0 4px #fff; }
  .cs-pal-sw:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .cs-pal-custom { display: flex; gap: 8px; margin-top: 12px; }
  .cs-pal-custom .cs-input { flex: 1; min-width: 0; text-transform: uppercase; }
  .cs-pal-pick { position: relative; flex: 0 0 auto; display: inline-grid; place-items: center; width: 34px; height: 30px; border-radius: 8px; border: 1px solid rgba(255,255,255,.18); color: #EEF0F5; cursor: pointer; overflow: hidden; background: conic-gradient(from 90deg, #F45866, #E4B45A, #18D49E, #4DA6FF, #B388FF, #F45866); }
  .cs-pal-pick svg { position: relative; z-index: 1; filter: drop-shadow(0 1px 2px rgba(0,0,0,.8)); }
  .cs-pal-pick input { position: absolute; inset: -8px; width: 60px; height: 50px; opacity: 0; cursor: pointer; }
  .cs-pal-opacity { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 10px; margin-top: 12px; font: 600 calc(10.5px * var(--font-scale, 1)) 'JetBrains Mono', ui-monospace, monospace; color: #949CAB; }
  .cs-pal-opacity input { accent-color: var(--accent); } .cs-pal-opacity output { min-width: 34px; text-align: right; color: #EEF0F5; }
  :root[data-motion="reduced"] .cs-pal-sw,
  :root[data-motion="reduced"] .cs-trigger { transition: none; }
  @media (prefers-reduced-motion: reduce) { :root:not([data-reduce-motion="off"]) .cs-pal-sw, :root:not([data-reduce-motion="off"]) .cs-trigger { transition: none; } }
`;
