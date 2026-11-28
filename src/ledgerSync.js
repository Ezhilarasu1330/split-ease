function sameJsonValue(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function mergeCollection(baseItems, localItems, remoteItems) {
  const baseById = new Map(baseItems.map((item) => [item.id, item]));
  const localById = new Map(localItems.map((item) => [item.id, item]));
  const remoteById = new Map(remoteItems.map((item) => [item.id, item]));
  const ids = new Set([...localById.keys(), ...remoteById.keys()]);
  const merged = [];

  ids.forEach((id) => {
    const baseItem = baseById.get(id);
    const localItem = localById.get(id);
    const remoteItem = remoteById.get(id);
    const localChanged = !sameJsonValue(localItem, baseItem);
    const mergedItem = localChanged ? localItem : remoteItem;

    if (mergedItem !== undefined) merged.push(mergedItem);
  });

  return merged;
}

export function mergeLedgerSnapshots(base, local, remote) {
  const merged = { ...remote };

  ['version', 'currency', 'simplifyDebts'].forEach((key) => {
    if (!sameJsonValue(local[key], base[key])) {
      merged[key] = local[key];
    }
  });

  ['members', 'groups', 'expenses', 'settlements'].forEach((key) => {
    merged[key] = mergeCollection(base[key], local[key], remote[key]);
  });
  merged.updatedAt = Math.max(Number(local.updatedAt) || 0, Number(remote.updatedAt) || 0);
  return merged;
}

export function sameExpenseCollection(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  const rightById = new Map(right.map((expense) => [expense.id, expense]));
  return left.every((expense) => sameJsonValue(expense, rightById.get(expense.id)));
}

export function canApplyExpenseChanges(currentExpenses, nextExpenses, actorId) {
  const currentById = new Map(currentExpenses.map((expense) => [expense.id, expense]));
  const nextById = new Map(nextExpenses.map((expense) => [expense.id, expense]));
  const ids = new Set([...currentById.keys(), ...nextById.keys()]);

  for (const id of ids) {
    const current = currentById.get(id);
    const next = nextById.get(id);
    const currentContent = current && { ...current, createdBy: undefined };
    const nextContent = next && { ...next, createdBy: undefined };
    const contentChanged = !sameJsonValue(currentContent, nextContent);
    const ownershipChanged =
      current &&
      next &&
      Object.prototype.hasOwnProperty.call(next, 'createdBy') &&
      next.createdBy !== current.createdBy;

    if (!contentChanged && !ownershipChanged) continue;
    if (!actorId) return false;
    if (current && current.createdBy !== actorId) return false;
    if (!current && next.createdBy !== actorId) return false;
    if (ownershipChanged) return false;
  }

  return true;
}
