import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareLedgerWrite } from '../netlify/shared/ledgerAuthorization.mjs';

const existingLedger = {
  expenses: [
    { id: 'owned', title: 'Owned expense', createdBy: 'user-a' },
    { id: 'legacy', title: 'Legacy expense' },
  ],
};

test('allows an owner to edit their expense', () => {
  const result = prepareLedgerWrite(
    existingLedger,
    { expenses: [{ ...existingLedger.expenses[0], title: 'Updated' }, existingLedger.expenses[1]] },
    'user-a'
  );

  assert.equal(result.ledger.expenses[0].title, 'Updated');
  assert.equal(result.ledger.expenses[0].createdBy, 'user-a');
});

test('rejects another user editing or deleting an expense', () => {
  const edited = prepareLedgerWrite(
    existingLedger,
    { expenses: [{ ...existingLedger.expenses[0], title: 'Changed' }, existingLedger.expenses[1]] },
    'user-b'
  );
  const deleted = prepareLedgerWrite(
    existingLedger,
    { expenses: [existingLedger.expenses[1]] },
    'user-b'
  );

  assert.match(edited.error, /Only the creator/);
  assert.match(deleted.error, /Only the creator/);
});

test('keeps expenses without a recorded creator read-only', () => {
  const result = prepareLedgerWrite(
    existingLedger,
    { expenses: [existingLedger.expenses[0], { id: 'legacy', title: 'Changed' }] },
    'user-a'
  );

  assert.match(result.error, /Only the creator/);
});

test('requires a verified user for new expenses and assigns only their identity', () => {
  const withoutUser = prepareLedgerWrite(existingLedger, {
    expenses: [...existingLedger.expenses, { id: 'new', title: 'New expense', createdBy: 'user-a' }],
  }, null);
  const withUser = prepareLedgerWrite(existingLedger, {
    expenses: [...existingLedger.expenses, { id: 'new', title: 'New expense', createdBy: 'user-a' }],
  }, 'user-a');

  assert.equal(withoutUser.requiresAuth, true);
  assert.equal(withUser.ledger.expenses.at(-1).createdBy, 'user-a');
});

test('preserves imported expenses without creator metadata as read-only', () => {
  const result = prepareLedgerWrite(existingLedger, {
    expenses: [...existingLedger.expenses, { id: 'imported', title: 'Imported expense' }],
  }, 'user-a');

  assert.equal(Object.prototype.hasOwnProperty.call(result.ledger.expenses.at(-1), 'createdBy'), false);
});

test('allows shared non-expense changes without changing expense ownership', () => {
  const result = prepareLedgerWrite(
    existingLedger,
    {
      groups: [{ id: 'group-1', name: 'Updated group' }],
      expenses: existingLedger.expenses,
    },
    null
  );

  assert.equal(result.ledger.groups[0].name, 'Updated group');
  assert.equal(result.ledger.expenses[0].createdBy, 'user-a');
});
