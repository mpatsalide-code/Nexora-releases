const test = require('node:test');
const assert = require('node:assert/strict');
const { createTransferEstimator } = require('./download-progress-model.cjs');

test('warms up and smooths bursty transfer samples', () => {
  const estimator = createTransferEstimator({ alpha: 0.2, warmupMs: 2000, stallMs: 5000 });
  estimator.sample(0, 10000000, 0);
  estimator.sample(1000000, 10000000, 500);
  assert.equal(estimator.sample(2000000, 10000000, 1000).speedBytesPerSecond, null);
  const first = estimator.sample(3000000, 10000000, 2500).speedBytesPerSecond;
  const second = estimator.sample(4100000, 10000000, 3500).speedBytesPerSecond;
  assert.ok(first > 0);
  assert.ok(second > first * 0.6 && second < first * 1.6);
});

test('calculates ETA from smoothed speed and hides it without a total', () => {
  const known = createTransferEstimator({ warmupMs: 0 });
  known.sample(0, 10000000, 0);
  known.sample(1000000, 10000000, 1000);
  const result = known.sample(2000000, 10000000, 2000);
  assert.ok(result.etaSeconds > 0);

  const unknown = createTransferEstimator({ warmupMs: 0 });
  unknown.sample(0, 0, 0);
  unknown.sample(1000000, 0, 1000);
  assert.equal(unknown.sample(2000000, 0, 2000).etaSeconds, null);
});

test('pause, completion and stalls clear live telemetry', () => {
  const estimator = createTransferEstimator({ warmupMs: 0, stallMs: 2000 });
  estimator.sample(0, 10000000, 0);
  estimator.sample(1000000, 10000000, 1000);
  assert.equal(estimator.sample(1000000, 10000000, 3500).speedBytesPerSecond, null);
  assert.equal(estimator.sample(1000000, 10000000, 3500, 'paused').etaSeconds, null);
  assert.equal(estimator.sample(10000000, 10000000, 4000, 'completed').speedBytesPerSecond, null);
});
