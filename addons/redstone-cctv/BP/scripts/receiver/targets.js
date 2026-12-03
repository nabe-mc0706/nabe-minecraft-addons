import { world } from '@minecraft/server';
import { read } from '../storage/records.js';

const PAGE_SIZE = 512;
const pageKey = (key, revision, page) => `cctv:targets:${key}:${revision}:${page}`;

export function readTargets(key, receiver) {
  if (!receiver.targets) return receiver.cameraId > 0 ? [receiver.cameraId] : [];
  const { revision, pages } = receiver.targets;
  const ids = [];
  for (let page = 0; page < pages; page++) {
    const raw = world.getDynamicProperty(pageKey(key, revision, page));
    if (typeof raw !== 'string') throw Error('Missing CCTV target page: ' + key);
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved) || !saved.every(id => Number.isSafeInteger(id) && id > 0)) {
      throw Error('Invalid CCTV target page: ' + key);
    }
    ids.push(...saved);
  }
  return ids;
}

export function removeTargets(key, receiver) {
  if (!receiver.targets) return;
  const { revision, pages } = receiver.targets;
  for (let page = 0; page < pages; page++) {
    world.setDynamicProperty(pageKey(key, revision, page), undefined);
  }
}

export function sameTargetSelection(first, second) {
  return !!first && !!second && first.owner === second.owner && first.cameraId === second.cameraId &&
    first.targets?.revision === second.targets?.revision && first.targets?.pages === second.targets?.pages;
}

export function saveTargets(key, receiver, ids, commit, controls = {}) {
  if (!ids.every(id => Number.isSafeInteger(id) && id > 0)) throw Error('Invalid CCTV camera selection');
  ids = [...new Set(ids)];
  // An open form may still hold a revision that another save has replaced.
  // Do not stage pages over that newer revision, or resurrect a removed receiver.
  const current = read(key);
  if (!sameTargetSelection(current, receiver)) {
    throw Error('CCTV receiver selection changed: ' + key);
  }
  const old = readTargets(key, current);
  if (old.length === ids.length && old.every((id, index) => id === ids[index])) {
    if (!Object.keys(controls).length) return current;
    const next = {...current, ...controls};
    commit(key, next);
    return next;
  }

  // Commit the receiver pointer only after its complete new selection is written.
  const revision = (current.targets?.revision ?? 0) + 1;
  const pages = Math.ceil(ids.length / PAGE_SIZE);
  const next = { ...current, ...controls, cameraId: ids[0] ?? 0, targets: { revision, pages }, lastTarget: 0 };
  let written = 0;
  try {
    for (; written < pages; written++) {
      const start = written * PAGE_SIZE;
      world.setDynamicProperty(pageKey(key, revision, written), JSON.stringify(ids.slice(start, start + PAGE_SIZE)));
    }
    commit(key, next);
  } catch (error) {
    removeTargets(key, { targets: { revision, pages: written } });
    throw error;
  }
  removeTargets(key, current);
  return next;
}
