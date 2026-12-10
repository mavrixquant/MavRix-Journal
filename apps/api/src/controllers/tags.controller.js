import * as tagsService from '../services/tags.service.js';

export async function list(req, res, next) {
  try {
    const tags = await tagsService.listTags(req.userId);
    res.json({ tags });
  } catch (e) {
    next(e);
  }
}

export async function create(req, res, next) {
  try {
    const tag = await tagsService.createTag(req.userId, req.body);
    res.status(201).json({ tag });
  } catch (e) {
    next(e);
  }
}

export async function update(req, res, next) {
  try {
    const tag = await tagsService.updateTag(req.userId, req.params.id, req.body);
    res.json({ tag });
  } catch (e) {
    next(e);
  }
}

export async function remove(req, res, next) {
  try {
    const result = await tagsService.deleteTag(req.userId, req.params.id);
    res.json(result);
  } catch (e) {
    next(e);
  }
}
