import { prisma } from '../lib/prisma.js';
import { HttpError } from '../middleware/error.js';
import { broadcastToUser } from '../lib/broadcaster.js';

const notify = (userId) =>
  broadcastToUser(userId, 'invalidate', {
    keys: [['tags'], ['trades'], ['notebook'], ['strategies']],
  });

function serializeTag(t) {
  return {
    id: t.id,
    name: t.name,
    category: t.category,
    tone: t.tone,
    color: t.color,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
}

function handleMissingTable(err, fallback) {
  if (err?.code === 'P2021' || err?.code === 'P2022') {
    if (fallback !== undefined) return fallback;
    throw new HttpError(
      503,
      'Custom tags table is not migrated yet. Run Prisma migrations on the API database.'
    );
  }
  throw err;
}

export async function listTags(userId) {
  try {
    const rows = await prisma.userTag.findMany({
      where: { userId },
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
    return rows.map(serializeTag);
  } catch (err) {
    return handleMissingTable(err, []);
  }
}

export async function createTag(userId, data) {
  try {
    const tag = await prisma.userTag.create({
      data: {
        userId,
        name: data.name,
        category: data.category ?? 'setup',
        tone: data.tone ?? (data.category === 'mistake' ? 'mistake' : data.category === 'setup' ? 'positive' : 'neutral'),
        color: data.color ?? '#F59E0B',
      },
    });
    notify(userId);
    return serializeTag(tag);
  } catch (err) {
    if (err.code === 'P2002') {
      throw new HttpError(409, `A tag named "${data.name}" already exists.`);
    }
    return handleMissingTable(err);
  }
}

export async function updateTag(userId, id, patch) {
  try {
    const existing = await prisma.userTag.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!existing) throw new HttpError(404, 'Tag not found');

    const data = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.category !== undefined) data.category = patch.category;
    if (patch.tone !== undefined) data.tone = patch.tone;
    if (patch.color !== undefined) data.color = patch.color;

    if (Object.keys(data).length === 0) {
      const current = await prisma.userTag.findUnique({ where: { id } });
      return serializeTag(current);
    }

    const updated = await prisma.userTag.update({
      where: { id },
      data,
    });
    notify(userId);
    return serializeTag(updated);
  } catch (err) {
    if (err.code === 'P2002') {
      throw new HttpError(409, `A tag named "${patch.name}" already exists.`);
    }
    return handleMissingTable(err);
  }
}

export async function deleteTag(userId, id) {
  try {
    const existing = await prisma.userTag.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!existing) throw new HttpError(404, 'Tag not found');

    const taggedTrades = await prisma.trade.findMany({
      where: {
        account: { userId },
        customTagIds: { has: id },
      },
      select: { id: true, customTagIds: true },
    });

    await prisma.$transaction([
      ...taggedTrades.map((t) =>
        prisma.trade.update({
          where: { id: t.id },
          data: {
            customTagIds: (t.customTagIds || []).filter((tagId) => tagId !== id),
          },
        })
      ),
      prisma.userTag.delete({ where: { id } }),
    ]);

    notify(userId);
    return { ok: true, detachedTrades: taggedTrades.length };
  } catch (err) {
    return handleMissingTable(err);
  }
}
