import assert from 'node:assert/strict';
import test from 'node:test';
import { eventConformance } from './fixtures/event-conformance.js';

eventConformance(test, assert);

import { messageBoxConformance } from './fixtures/messagebox-conformance.js';
messageBoxConformance(test, assert);
