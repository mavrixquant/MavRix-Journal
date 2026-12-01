"use client";

import { cn } from './cn';

export function Toggle({ on, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={cn(
        'settings-switch',
        on ? 'is-on' : ''
      )}
      onClick={() => onChange(!on)}
    />
  );
}