const DEMO_EXPENSES = new Map([
  ['exp_1', { title: 'Monthly Flat Rent', amountCents: 3600000 }],
  ['exp_2', { title: 'ACT Fibernet & Electricity', amountCents: 360000 }],
  ['exp_3', { title: 'Beachfront Villa & Scooter Rental', amountCents: 1200000 }],
  ['exp_4', { title: 'Coffee & Croissants', amountCents: 68000 }],
]);

const DEMO_GROUPS = new Map([
  ['g_apt', { name: 'Indiranagar Flat 4B', type: 'Apartment' }],
  ['g_goa', { name: 'Goa Weekend Trip', type: 'Trip' }],
]);

const DEMO_MEMBERS = new Map([
  ['m_you', 'Aarav (You)'],
  ['m_priya', 'Priya'],
  ['m_rohan', 'Rohan'],
  ['m_meera', 'Meera'],
]);

const DEFAULT_MEMBER = { id: 'm_you', name: 'You', colorIdx: 0 };

function isDemoExpense(expense) {
  const sample = DEMO_EXPENSES.get(expense.id);
  return sample && expense.title === sample.title && expense.amountCents === sample.amountCents;
}

function isDemoGroup(group) {
  const sample = DEMO_GROUPS.get(group.id);
  return sample && group.name === sample.name && group.type === sample.type;
}

export function removeBuiltInDemoData(ledger) {
  const expenses = ledger.expenses.filter((expense) => !isDemoExpense(expense));
  const remainingGroupReferences = new Set([
    ...expenses.filter((expense) => expense.scopeType === 'group').map((expense) => expense.groupId),
    ...ledger.settlements
      .filter((settlement) => settlement.scopeType === 'group')
      .map((settlement) => settlement.groupId),
  ]);
  const groups = ledger.groups.filter(
    (group) => !isDemoGroup(group) || remainingGroupReferences.has(group.id)
  );
  const referencedMembers = new Set();

  groups.forEach((group) => group.memberIds.forEach((memberId) => referencedMembers.add(memberId)));
  expenses.forEach((expense) => {
    if (expense.paidBy) referencedMembers.add(expense.paidBy);
    Object.keys(expense.shares || {}).forEach((memberId) => referencedMembers.add(memberId));
    (expense.friendIds || []).forEach((memberId) => referencedMembers.add(memberId));
  });
  ledger.settlements.forEach((settlement) => {
    if (settlement.fromId) referencedMembers.add(settlement.fromId);
    if (settlement.toId) referencedMembers.add(settlement.toId);
  });

  const members = ledger.members.flatMap((member) => {
    if (DEMO_MEMBERS.get(member.id) !== member.name) return [member];
    if (member.id === 'm_you') return [{ ...member, name: 'You' }];
    return referencedMembers.has(member.id) ? [member] : [];
  });
  if (members.length === 0) members.push({ ...DEFAULT_MEMBER });

  const cleaned = { ...ledger, members, groups, expenses };
  const changed = JSON.stringify(cleaned) !== JSON.stringify(ledger);
  return {
    changed,
    ledger: changed ? { ...cleaned, updatedAt: Date.now() } : ledger,
  };
}
