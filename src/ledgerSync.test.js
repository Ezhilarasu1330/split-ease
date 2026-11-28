import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canApplyExpenseChanges,
  mergeLedgerSnapshots,
  sameExpenseCollection,
} from './ledgerSync.js';

const baseLedger = {
  version: 1,
  currency: 'INR',
  simplifyDebts: true,
  members: [{ id: 'm1', name: 'Member' }],
  groups: [],
  expenses: [{ id: 'e1', title: 'Existing', createdBy: 'owner-a' }],
  settlements: [],
  updatedAt: 1,
};

test('merges separate expenses created on different devices', () => {
  const local = {
    ...baseLedger,
    expenses: [...baseLedger.expenses, { id: 'e2', title: 'Local', createdBy: 'owner-a' }],
    updatedAt: 2,
  };
  const remote = {
    ...baseLedger,
    expenses: [...baseLedger.expenses, { id: 'e3', title: 'Remote', createdBy: 'owner-b' }],
    updatedAt: 3,
  };

  const merged = mergeLedgerSnapshots(baseLedger, local, remote);

  assert.deepEqual(merged.expenses.map(({ id }) => id), ['e1', 'e2', 'e3']);
  assert.equal(merged.updatedAt, 3);
});

test('allows an owner to edit their expense but rejects edits by another user', () => {
  const edited = [{ id: 'e1', title: 'Updated', createdBy: 'owner-a' }];

  assert.equal(canApplyExpenseChanges(baseLedger.expenses, edited, 'owner-a'), true);
  assert.equal(canApplyExpenseChanges(baseLedger.expenses, edited, 'owner-b'), false);
  assert.equal(canApplyExpenseChanges(baseLedger.expenses, edited, null), false);
});

test('keeps expenses without recorded owners read-only', () => {
  const legacy = [{ id: 'old', title: 'Legacy expense' }];

  assert.equal(canApplyExpenseChanges(legacy, [{ ...legacy[0], title: 'Changed' }], 'owner-a'), false);
  assert.equal(canApplyExpenseChanges(legacy, [], 'owner-a'), false);
});

test('does not treat expense ordering as a shared-data change', () => {
  const expenses = [
    { id: 'e1', title: 'First', createdBy: 'owner-a' },
    { id: 'e2', title: 'Second', createdBy: 'owner-b' },
  ];

  assert.equal(sameExpenseCollection(expenses, [...expenses].reverse()), true);
});
