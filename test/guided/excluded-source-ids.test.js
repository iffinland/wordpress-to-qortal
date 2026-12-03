import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeWorkflowOptions, WorkflowService } from '../../lib/engine/workflow.js';

test('guided options keep numeric excluded source ids and a large publication package', () => {
  const config = normalizeWorkflowOptions({ mode: 'range', after: '2025-10-01', contentTypes: ['post'], batchSize: 300, excludeSourceIds: ['9509', '9509', ' 12 '] });
  assert.deepEqual(config.excludeSourceIds, ['9509', '12']);
  assert.equal(config.batchSize, 300);
  assert.equal(normalizeWorkflowOptions({ mode: 'sample' }).excludeSourceIds, undefined);
  assert.throws(() => normalizeWorkflowOptions({ mode: 'sample', excludeSourceIds: ['login'] }), /numeric/);
  assert.throws(() => normalizeWorkflowOptions({ mode: 'sample', batchSize: 1001 }), /batch size/);
});

test('guided plans pass the exclusion to the planner', () => {
  const config = normalizeWorkflowOptions({ mode: 'archive', contentTypes: ['page'], excludeSourceIds: '9509' });
  const options = WorkflowService.prototype.planOptions.call({}, config, ['page:13']);
  assert.deepEqual(options.filters.excludeSourceIds, ['9509']);
  assert.deepEqual(options.filters.sourceKeys, ['page:13']);
});
