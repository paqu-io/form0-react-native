import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

// Metro ships all of an entry, asked for one name of it or for all.
const SOURCE = new URL('../src/', import.meta.url);
const files = readdirSync(SOURCE, { recursive: true })
  .filter((file) => /\.jsx?$/.test(file))
  .map((file) => [file, readFileSync(new URL(file, SOURCE), 'utf8')]);
const names = (list) =>
  list
    .split(',')
    .map((name) => name.trim().split(/\s+as\s+/)[0])
    .filter(Boolean);

test("form0-core's main entry and lucide-react-native stay out of the app", () => {
  const whole = files.filter(([, code]) =>
    /from '(form0-core|lucide-react-native)'/.test(code)
  );
  assert.deepEqual(
    whole.map(([file]) => file),
    []
  );
});

test('every icon asked for is in icons.js, and every icon there is used', () => {
  const [, icons] = files.find(([file]) => file === 'icons.js');
  const there = [...icons.matchAll(/^export (?:const|function) (\w+)/gm)].map(([, name]) => name);
  const asked = files.flatMap(([, code]) =>
    [...code.matchAll(/import \{([^}]*)\} from '[./]+\/icons\.js'/g)].flatMap(([, list]) =>
      names(list)
    )
  );
  assert.deepEqual([...new Set(asked)].sort(), there.sort());
});
