import test from 'node:test';
import assert from 'node:assert/strict';
import { createInstancePathLabeler } from '../src/utils/submission-presentation.js';

const schema = {
  form: {
    name: 'Survey',
    elements: [
      {
        type: 'RepeatableSection',
        key: 'rooms',
        data_name: 'rooms',
        label: 'Rooms',
        elements: [{ type: 'TextField', key: 'name', data_name: 'name', label: 'Name' }],
      },
    ],
  },
};
const snapshot = { repeatable: { rooms: [{ id: 'a', values: { name: 'Kitchen' } }] } };
const path = [{ repeatableKey: 'rooms', instanceId: 'a', index: 0, identity: 'id' }];

test('a row title names a path segment before the generic "<label> N"', () => {
  assert.equal(createInstancePathLabeler(schema, snapshot)(path), 'Rooms 1');
  const titled = createInstancePathLabeler(schema, snapshot, {
    rowTitle: (key, row) => (key === 'rooms' ? row.values.name : null),
  });
  assert.equal(titled(path), 'Kitchen');
});
