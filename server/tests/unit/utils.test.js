// Unit tests for the request helpers in server/utils.js. Pure logic, no database.
const { TASK_STATUSES, PRIORITIES, missingFields, buildUpdate } = require('../../utils');

describe('missingFields', () => {
  test('UT-26 returns nothing when every required field is present', () => {
    expect(missingFields({ title: 'Essay', workspace_id: 1 }, ['title', 'workspace_id'])).toEqual([]);
  });

  test('UT-27 reports fields that are absent, null or an empty string', () => {
    const body = { a: undefined, b: null, c: '', d: 'ok' };
    expect(missingFields(body, ['a', 'b', 'c', 'd', 'e'])).toEqual(['a', 'b', 'c', 'e']);
  });

  test('UT-28 treats 0 and false as present values', () => {
    expect(missingFields({ n: 0, flag: false }, ['n', 'flag'])).toEqual([]);
  });
});

describe('buildUpdate', () => {
  test('UT-29 builds a SET clause from only the allowed fields that were sent', () => {
    const result = buildUpdate({ title: 'New', status: 'Done' }, ['title', 'notes', 'status']);
    expect(result).toEqual({ setClause: 'title = ?, status = ?', values: ['New', 'Done'] });
  });

  test('UT-30 ignores fields that are not allowed (e.g. an injected primary key)', () => {
    const result = buildUpdate({ title: 'New', task_id: 99, 'x; DROP TABLE task': 1 }, ['title']);
    expect(result).toEqual({ setClause: 'title = ?', values: ['New'] });
  });

  test('UT-31 keeps null so a column can be cleared', () => {
    expect(buildUpdate({ notes: null }, ['notes'])).toEqual({ setClause: 'notes = ?', values: [null] });
  });

  test('UT-32 returns an empty clause when nothing updatable was sent', () => {
    expect(buildUpdate({ other: 1 }, ['title'])).toEqual({ setClause: '', values: [] });
  });
});

describe('allowed values', () => {
  test('UT-33 statuses and priorities match the database enums', () => {
    expect(TASK_STATUSES).toEqual(['To Do', 'In Progress', 'Review', 'Done']);
    expect(PRIORITIES).toEqual(['Low', 'Medium', 'High']);
  });
});
