import test from 'node:test';
import assert from 'node:assert/strict';
import { removeBuiltInDemoData } from '../shared/demoData.js';

const demoLedger = {
  version: 1,
  currency: 'INR',
  simplifyDebts: true,
  members: [
    { id: 'm_you', name: 'Aarav (You)', colorIdx: 0 },
    { id: 'm_priya', name: 'Priya', colorIdx: 1 },
    { id: 'm_rohan', name: 'Rohan', colorIdx: 2 },
    { id: 'm_meera', name: 'Meera', colorIdx: 3 },
  ],
  groups: [
    { id: 'g_apt', name: 'Indiranagar Flat 4B', type: 'Apartment', memberIds: ['m_you', 'm_priya'] },
    { id: 'g_real', name: 'Real group', type: 'Trip', memberIds: ['m_you', 'm_priya'] },
  ],
  expenses: [
    { id: 'exp_1', title: 'Monthly Flat Rent', amountCents: 3600000, groupId: 'g_apt', scopeType: 'group' },
    { id: 'expense_real', title: 'Actual expense', amountCents: 1000, groupId: 'g_real', scopeType: 'group' },
  ],
  settlements: [],
  updatedAt: 1,
};

test('removes recognized demo rows while preserving other ledger data', () => {
  const { changed, ledger } = removeBuiltInDemoData(demoLedger);

  assert.equal(changed, true);
  assert.deepEqual(ledger.expenses.map(({ id }) => id), ['expense_real']);
  assert.deepEqual(ledger.groups.map(({ id }) => id), ['g_real']);
  assert.deepEqual(ledger.members.map(({ id, name }) => ({ id, name })), [
    { id: 'm_you', name: 'You' },
    { id: 'm_priya', name: 'Priya' },
  ]);
});

test('preserves a demo group still referenced by non-demo expenses', () => {
  const ledgerWithRealExpenseInSeedGroup = {
    ...demoLedger,
    expenses: [
      ...demoLedger.expenses,
      { id: 'expense_real_2', title: 'Actual expense', amountCents: 2000, groupId: 'g_apt', scopeType: 'group' },
    ],
  };

  const { ledger } = removeBuiltInDemoData(ledgerWithRealExpenseInSeedGroup);

  assert.deepEqual(ledger.groups.map(({ id }) => id), ['g_apt', 'g_real']);
  assert.equal(ledger.expenses.some(({ id }) => id === 'exp_1'), false);
});

test('is idempotent and keeps a generic member when the ledger has no members', () => {
  const cleaned = removeBuiltInDemoData(demoLedger).ledger;
  const again = removeBuiltInDemoData(cleaned);
  const empty = removeBuiltInDemoData({
    ...cleaned,
    members: [],
    groups: [],
    expenses: [],
    settlements: [],
  });

  assert.equal(again.changed, false);
  assert.deepEqual(empty.ledger.members, [{ id: 'm_you', name: 'You', colorIdx: 0 }]);
});
