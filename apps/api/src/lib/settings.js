import {
  DEFAULT_GEX_CONFIG,
  DEFAULT_SITE_MAINTENANCE,
  normalizeGexConfig,
  normalizePageControls,
  normalizeSiteMaintenance,
} from '@mavrix/shared';
import { prisma } from './prisma.js';

const CACHE_TTL_MS = 15_000;

export const DEFAULTS = Object.freeze({
  signupsEnabled: true,
  requireEmailVerification: true,
  maintenanceMode: false,
  maintenanceMessage: 'We are performing scheduled maintenance. Back shortly.',
  siteMaintenance: DEFAULT_SITE_MAINTENANCE,
  pageControls: normalizePageControls({}),
  gexConfig: DEFAULT_GEX_CONFIG,
  maxAccountsPerUser: 10,
  maxSyncedAccountsPro: 25,
  maxTradesPerAccount: 10_000,
  announcementBanner: '',
});

let cache = null;
let seedingPromise = null;

function hydrateSettings(rawMap) {
  const merged = { ...DEFAULTS, ...rawMap };
  const siteMaintenance = normalizeSiteMaintenance(merged.siteMaintenance, {
    maintenanceMode: merged.maintenanceMode,
    maintenanceMessage: merged.maintenanceMessage,
  });
  const pageControls = normalizePageControls(merged.pageControls);
  const gexConfig = normalizeGexConfig(merged.gexConfig);
  return {
    ...merged,
    siteMaintenance,
    pageControls,
    gexConfig,
    maintenanceMode: siteMaintenance.enabled,
    maintenanceMessage: siteMaintenance.message,
  };
}

async function loadAll() {
  const rows = await prisma.siteSetting.findMany();
  const map = {};
  for (const row of rows) map[row.key] = row.value;

  const missing = Object.keys(DEFAULTS).filter((k) => !(k in map));
  if (missing.length > 0) {
    const initialSiteMaint = normalizeSiteMaintenance(map.siteMaintenance, {
      maintenanceMode: map.maintenanceMode,
      maintenanceMessage: map.maintenanceMessage,
    });
    await prisma.$transaction(
      missing.map((key) => {
        const val =
          key === 'siteMaintenance' ? initialSiteMaint : DEFAULTS[key];
        return prisma.siteSetting.upsert({
          where: { key },
          create: { key, value: val },
          update: {},
        });
      })
    );
    for (const key of missing) {
      map[key] =
        key === 'siteMaintenance' ? initialSiteMaint : DEFAULTS[key];
    }
  }

  return hydrateSettings(map);
}

export async function getSettings() {
  if (cache && cache.expiresAt > Date.now()) return cache.value;

  if (!seedingPromise) {
    seedingPromise = loadAll()
      .then((value) => {
        cache = { value, expiresAt: Date.now() + CACHE_TTL_MS };
        return value;
      })
      .finally(() => {
        seedingPromise = null;
      });
  }
  return seedingPromise;
}

export async function updateSettings(partial, updatedBy = null) {
  const current = await getSettings();
  const nextPartial = { ...(partial || {}) };

  // Keep siteMaintenance <-> legacy maintenanceMode/maintenanceMessage synchronized
  if ('siteMaintenance' in nextPartial) {
    const norm = normalizeSiteMaintenance(nextPartial.siteMaintenance);
    nextPartial.siteMaintenance = norm;
    nextPartial.maintenanceMode = norm.enabled;
    nextPartial.maintenanceMessage = norm.message;
  } else if (
    'maintenanceMode' in nextPartial ||
    'maintenanceMessage' in nextPartial
  ) {
    const norm = normalizeSiteMaintenance({
      ...current.siteMaintenance,
      enabled:
        'maintenanceMode' in nextPartial
          ? Boolean(nextPartial.maintenanceMode)
          : current.siteMaintenance.enabled,
      message:
        'maintenanceMessage' in nextPartial
          ? nextPartial.maintenanceMessage
          : current.siteMaintenance.message,
    });
    nextPartial.siteMaintenance = norm;
    nextPartial.maintenanceMode = norm.enabled;
    nextPartial.maintenanceMessage = norm.message;
  }

  if ('pageControls' in nextPartial) {
    nextPartial.pageControls = normalizePageControls(nextPartial.pageControls);
  }

  if ('gexConfig' in nextPartial) {
    nextPartial.gexConfig = normalizeGexConfig({
      ...(current.gexConfig || DEFAULT_GEX_CONFIG),
      ...(nextPartial.gexConfig || {}),
    });
  }

  const allowed = Object.keys(DEFAULTS);
  const entries = Object.entries(nextPartial).filter(([k]) =>
    allowed.includes(k)
  );
  if (entries.length === 0) return current;

  await prisma.$transaction(
    entries.map(([key, value]) =>
      prisma.siteSetting.upsert({
        where: { key },
        create: { key, value, updatedBy },
        update: { value, updatedBy },
      })
    )
  );

  cache = null;
  return getSettings();
}

export async function getSetting(key) {
  const all = await getSettings();
  return all[key];
}

export function invalidateSettingsCache() {
  cache = null;
}
