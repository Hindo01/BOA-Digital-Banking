const test = require('node:test');
const assert = require('node:assert/strict');
const { assertDevelopmentOnly } = require('../src/services/dev-admin-recovery');

test('la récupération administrateur est bloquée en production', () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    assert.throws(assertDevelopmentOnly, { code: 'DEV_RECOVERY_DISABLED' });
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});

test('la récupération administrateur est disponible uniquement en développement', () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  try { assert.doesNotThrow(assertDevelopmentOnly); }
  finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});
