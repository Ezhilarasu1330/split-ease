function sameJsonValue(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function withoutOwner(expense) {
  const { createdBy, ...content } = expense;
  return content;
}

export function prepareLedgerWrite(currentLedger, proposedLedger, userId) {
  const currentExpenses = currentLedger?.expenses || [];
  const currentById = new Map(currentExpenses.map((expense) => [expense.id, expense]));
  const proposedById = new Map(proposedLedger.expenses.map((expense) => [expense.id, expense]));

  if (currentById.size !== currentExpenses.length || proposedById.size !== proposedLedger.expenses.length) {
    return { error: 'Expense IDs must be unique.' };
  }

  for (const [id, current] of currentById) {
    const proposed = proposedById.get(id);
    if (!proposed) {
      if (!userId) return { requiresAuth: true };
      if (current.createdBy !== userId) {
        return { error: 'Only the creator can delete this expense.' };
      }
      continue;
    }

    const contentChanged = !sameJsonValue(withoutOwner(current), withoutOwner(proposed));
    const ownerChanged =
      Object.prototype.hasOwnProperty.call(proposed, 'createdBy') &&
      proposed.createdBy !== current.createdBy;

    if (!contentChanged && !ownerChanged) continue;
    if (!userId) return { requiresAuth: true };
    if (current.createdBy !== userId) {
      return { error: 'Only the creator can edit this expense.' };
    }
    if (ownerChanged) {
      return { error: 'Expense ownership cannot be changed.' };
    }
  }

  for (const [id, proposed] of proposedById) {
    if (currentById.has(id)) continue;
    if (!userId) return { requiresAuth: true };
    if (proposed.createdBy && proposed.createdBy !== userId) {
      return { error: 'New expenses must belong to the signed-in creator.' };
    }
  }

  const expenses = proposedLedger.expenses.map((expense) => {
    const existing = currentById.get(expense.id);
    if (existing) {
      if (existing.createdBy) return { ...expense, createdBy: existing.createdBy };
      const { createdBy, ...legacyExpense } = expense;
      return legacyExpense;
    }
    if (expense.createdBy === userId) return expense;
    const { createdBy, ...unownedExpense } = expense;
    return unownedExpense;
  });

  return { ledger: { ...proposedLedger, expenses } };
}
