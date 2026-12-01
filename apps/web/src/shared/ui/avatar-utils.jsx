"use client";

/**
 * Generates initials from a user object for avatar fallback display.
 * Priority: firstName+lastName → firstName → username → email
 */
export function initialsOf(u) {
  if (!u) return '?';
  const a = (u.firstName || '').trim();
  const b = (u.lastName || '').trim();
  if (a && b) return (a[0] + b[0]).toUpperCase();
  if (a) return a.slice(0, 2).toUpperCase();
  if (u.username) return u.username.slice(0, 2).toUpperCase();
  if (u.email) return u.email.slice(0, 2).toUpperCase();
  return '?';
}

/**
 * Generates a display name from a user object.
 * Priority: firstName+lastName → firstName → username → email
 */
export function displayNameOf(u) {
  if (!u) return 'Unknown';
  const a = (u.firstName || '').trim();
  const b = (u.lastName || '').trim();
  if (a && b) return `${a} ${b}`;
  if (a) return a;
  return u.username || u.email || 'Unknown';
}