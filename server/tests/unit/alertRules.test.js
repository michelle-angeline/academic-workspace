// Unit tests for the early-alert rule engine (server/alertRules.js). Pure logic, no database.
// Every test passes a fixed "today" so the results don't depend on when the tests are run.
const { ALERT_TYPES, RULE_ORDER, matchRules, alertMessage } = require('../../alertRules');

const TODAY = new Date(2026, 11, 8); // Tue 8 Dec 2026, local midnight

// "YYYY-MM-DD 00:00:00" for TODAY + n days (the format the database returns)
function day(n) {
  const d = new Date(TODAY);
  d.setDate(d.getDate() + n);
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} 00:00:00`;
}

// A healthy task: Medium, In Progress, no deadline, updated today
const task = (fields = {}) => ({
  status: 'In Progress',
  priority: 'Medium',
  deadline: null,
  created_at: day(0),
  ...fields,
});
const kinds = (row) => matchRules(row, TODAY).map((m) => m.kind);

describe('matchRules: general', () => {
  test('UT-01 a healthy task triggers no rules', () => {
    expect(matchRules(task(), TODAY)).toEqual([]);
  });

  test('UT-02 a Done task never triggers any rule, even if overdue, High priority and idle', () => {
    const row = task({ status: 'Done', priority: 'High', deadline: day(-10), created_at: day(-30) });
    expect(matchRules(row, TODAY)).toEqual([]);
  });

  test('UT-03 several matching rules are returned in RULE_ORDER', () => {
    const row = task({ status: 'To Do', priority: 'Low', deadline: day(-2), created_at: day(-10) });
    expect(kinds(row)).toEqual(['overdue', 'inactive']);
  });

  test('UT-04 every rule has an alert_type stored in the database', () => {
    expect(RULE_ORDER).toEqual(['overdue', 'due', 'inactive', 'priority']);
    expect(ALERT_TYPES).toEqual({ overdue: 'Overdue', due: 'Due Soon', inactive: 'Inactive', priority: 'High Priority' });
  });
});

describe('Rule 1: overdue', () => {
  test('UT-05 deadline in the past triggers overdue with the number of days late', () => {
    expect(matchRules(task({ deadline: day(-3) }), TODAY)).toEqual([{ kind: 'overdue', days: 3 }]);
  });

  test('UT-06 deadline yesterday is overdue by 1 day (boundary)', () => {
    expect(matchRules(task({ deadline: day(-1) }), TODAY)).toEqual([{ kind: 'overdue', days: 1 }]);
  });

  test('UT-07 an overdue task does not also get a due-soon alert', () => {
    expect(kinds(task({ deadline: day(-1) }))).not.toContain('due');
  });
});

describe('Rule 2: due soon (within 3 days)', () => {
  test('UT-08 deadline today triggers due soon with 0 days', () => {
    expect(matchRules(task({ deadline: day(0) }), TODAY)).toEqual([{ kind: 'due', days: 0 }]);
  });

  test('UT-09 deadline in exactly 3 days still triggers (boundary)', () => {
    expect(matchRules(task({ deadline: day(3) }), TODAY)).toEqual([{ kind: 'due', days: 3 }]);
  });

  test('UT-10 deadline in 4 days does not trigger (boundary)', () => {
    expect(matchRules(task({ deadline: day(4) }), TODAY)).toEqual([]);
  });

  test('UT-11 a task without a deadline is never overdue or due soon', () => {
    expect(kinds(task({ deadline: null }))).toEqual([]);
  });
});

describe('Rule 3: inactive (no updates for 7+ days)', () => {
  test('UT-12 exactly 7 idle days triggers inactive (boundary)', () => {
    expect(matchRules(task({ created_at: day(-7) }), TODAY)).toEqual([{ kind: 'inactive', days: 7 }]);
  });

  test('UT-13 6 idle days does not trigger (boundary)', () => {
    expect(matchRules(task({ created_at: day(-6) }), TODAY)).toEqual([]);
  });

  test.each([
    ['To Do', 'Low'],
    ['To Do', 'Medium'],
    ['In Progress', 'Low'],
    ['In Progress', 'High'],
    ['Review', 'Medium'],
    ['Review', 'High'],
  ])('UT-14 applies to an idle %s task with %s priority', (status, priority) => {
    expect(kinds(task({ status, priority, created_at: day(-10) }))).toEqual(['inactive']);
  });

  test('UT-15 skips High priority To Do tasks, which Rule 4 already flags', () => {
    expect(kinds(task({ status: 'To Do', priority: 'High', created_at: day(-10) }))).toEqual(['priority']);
  });

  test('UT-16 uses updated_at when present, instead of created_at', () => {
    const row = task({ created_at: day(-30), updated_at: day(-2) });
    expect(kinds(row)).toEqual([]);
  });
});

describe('Rule 4: High priority but not started', () => {
  test('UT-17 High priority in To Do triggers immediately', () => {
    expect(matchRules(task({ status: 'To Do', priority: 'High' }), TODAY)).toEqual([{ kind: 'priority', days: null }]);
  });

  test.each(['In Progress', 'Review'])('UT-18 High priority in %s does not trigger', (status) => {
    expect(kinds(task({ status, priority: 'High' }))).toEqual([]);
  });

  test.each(['Low', 'Medium'])('UT-19 %s priority in To Do does not trigger', (priority) => {
    expect(kinds(task({ status: 'To Do', priority }))).toEqual([]);
  });
});

describe('alertMessage', () => {
  test('UT-20 overdue message uses singular and plural days', () => {
    const row = task({ status: 'In Progress', deadline: day(-1) });
    expect(alertMessage('overdue', 1, row)).toBe("Deadline passed 1 day ago and the task is still in 'In Progress'.");
    expect(alertMessage('overdue', 4, row)).toBe("Deadline passed 4 days ago and the task is still in 'In Progress'.");
  });

  test('UT-21 due-soon message says today / tomorrow / in N days, with the deadline date', () => {
    const row = task({ status: 'To Do', deadline: '2026-12-10 00:00:00' });
    expect(alertMessage('due', 0, row)).toBe("Target deadline is today (Dec 10, 2026) and the task is still in 'To Do'.");
    expect(alertMessage('due', 1, row)).toBe("Target deadline is tomorrow (Dec 10, 2026) and the task is still in 'To Do'.");
    expect(alertMessage('due', 2, row)).toBe("Target deadline is in 2 days (Dec 10, 2026) and the task is still in 'To Do'.");
  });

  test('UT-22 due-soon message includes the time when the deadline is not midnight', () => {
    const row = task({ status: 'To Do', deadline: '2026-12-10 14:30:00' });
    expect(alertMessage('due', 2, row)).toContain('(Dec 10, 2026, 2:30 PM)');
  });

  test('UT-23 inactive message names the status and idle days', () => {
    expect(alertMessage('inactive', 9, task({ status: 'Review' }))).toBe("In 'Review' with no updates to the task for 9 days.");
  });

  test('UT-24 priority message mentions the deadline only when there is one', () => {
    expect(alertMessage('priority', null, task({ status: 'To Do' }))).toBe("Marked High priority but still in 'To Do'.");
    expect(alertMessage('priority', null, task({ status: 'To Do', deadline: '2026-12-20 00:00:00' }))).toBe(
      "Marked High priority but still in 'To Do', with the deadline on Dec 20, 2026."
    );
  });

  test('UT-25 messages are cut to 255 characters (the alert_message column size)', () => {
    expect(alertMessage('inactive', 9, task({ status: 'x'.repeat(400) }))).toHaveLength(255);
  });
});

describe('matchRules: custom settings from the Settings page', () => {
  const settings = (changes = {}) => ({
    dueSoon: { enabled: true, days: 3, ...changes.dueSoon },
    stalled: { enabled: true, days: 7, ...changes.stalled },
    highPriority: { enabled: true, ...changes.highPriority },
  });
  const kindsWith = (row, s) => matchRules(row, TODAY, s).map((m) => m.kind);

  test('UT-34 without settings the defaults apply (due soon ≤ 3 days, inactive ≥ 7 days)', () => {
    expect(kinds(task({ deadline: day(4) }))).toEqual([]);
    expect(kinds(task({ deadline: day(3) }))).toEqual(['due']);
    expect(kinds(task({ created_at: day(-6) }))).toEqual([]);
    expect(kinds(task({ created_at: day(-7) }))).toEqual(['inactive']);
  });

  test('UT-35 a 5-day due-soon window flags a task due in 4 or 5 days, not 6', () => {
    const s = settings({ dueSoon: { days: 5 } });
    expect(kindsWith(task({ deadline: day(4) }), s)).toEqual(['due']);
    expect(kindsWith(task({ deadline: day(5) }), s)).toEqual(['due']);
    expect(kindsWith(task({ deadline: day(6) }), s)).toEqual([]);
  });

  test('UT-36 a 1-day due-soon window only flags today and tomorrow', () => {
    const s = settings({ dueSoon: { days: 1 } });
    expect(kindsWith(task({ deadline: day(1) }), s)).toEqual(['due']);
    expect(kindsWith(task({ deadline: day(2) }), s)).toEqual([]);
  });

  test('UT-37 the inactivity threshold follows the setting (3 and 14 days)', () => {
    expect(kindsWith(task({ created_at: day(-3) }), settings({ stalled: { days: 3 } }))).toEqual(['inactive']);
    expect(kindsWith(task({ created_at: day(-13) }), settings({ stalled: { days: 14 } }))).toEqual([]);
    expect(kindsWith(task({ created_at: day(-14) }), settings({ stalled: { days: 14 } }))).toEqual(['inactive']);
  });

  test('UT-38 switched-off rules never fire; Rule 1 (overdue) cannot be switched off', () => {
    const off = settings({ dueSoon: { enabled: false }, stalled: { enabled: false }, highPriority: { enabled: false } });
    expect(kindsWith(task({ deadline: day(1) }), off)).toEqual([]);
    expect(kindsWith(task({ created_at: day(-30) }), off)).toEqual([]);
    expect(kindsWith(task({ priority: 'High', status: 'To Do' }), off)).toEqual([]);
    expect(kindsWith(task({ deadline: day(-1) }), off)).toEqual(['overdue']);
  });

  test('UT-39 with Rule 4 switched off, an idle High + To Do task gets the Inactive alert instead', () => {
    const row = task({ priority: 'High', status: 'To Do', created_at: day(-10) });
    expect(kindsWith(row, settings())).toEqual(['priority']);
    expect(kindsWith(row, settings({ highPriority: { enabled: false } }))).toEqual(['inactive']);
  });
});
