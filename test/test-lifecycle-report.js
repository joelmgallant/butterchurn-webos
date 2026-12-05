// Run: node test/test-lifecycle-report.js
'use strict';
var assert = require('assert');
var LifecycleReport = require('../web/lifecycle-report.js');

var tests = [];
function test(name, fn) { tests.push({ name: name, fn: fn }); }

// A minimal EventTarget: enough for addEventListener and a manual dispatch.
function fakeTarget(extra) {
  var listeners = {};
  var target = Object.assign({
    addEventListener: function (type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    fire: function (type, event) {
      (listeners[type] || []).forEach(function (listener) { listener(Object.assign({ type: type }, event || {})); });
    }
  }, extra || {});
  return target;
}

function setup() {
  var sent = [];
  var closedFor = [];
  var clock = { ms: 1000 };
  var win = fakeTarget({ close: function () { closedFor.push('real close'); } });
  var doc = fakeTarget({ visibilityState: 'visible', hidden: false });
  var canvas = fakeTarget();
  LifecycleReport.install({
    window: win,
    document: doc,
    canvas: canvas,
    now: function () { return clock.ms; },
    send: function (event) { sent.push(event); }
  });
  return { sent: sent, closedFor: closedFor, clock: clock, win: win, doc: doc, canvas: canvas };
}

test('a visibility change reports the new state and seconds since install', function () {
  var page = setup();
  page.clock.ms = 123700;
  page.doc.visibilityState = 'hidden';
  page.doc.hidden = true;
  page.doc.fire('visibilitychange');
  assert.deepStrictEqual(page.sent, [{ lifecycle: 'visibilitychange', secondsUp: 122.7, visibilityState: 'hidden', hidden: true }]);
});

test('pagehide, beforeunload and unload are each reported', function () {
  var page = setup();
  page.win.fire('pagehide', { persisted: false });
  page.win.fire('beforeunload');
  page.win.fire('unload');
  assert.deepStrictEqual(page.sent.map(function (event) { return event.lifecycle; }), ['pagehide', 'beforeunload', 'unload']);
  assert.strictEqual(page.sent[0].persisted, false);
});

test('webOS relaunch, focus changes and freeze/resume are reported', function () {
  var page = setup();
  page.doc.fire('webOSRelaunch', { detail: { from: 'sam' } });
  page.win.fire('blur');
  page.win.fire('focus');
  page.doc.fire('freeze');
  page.doc.fire('resume');
  assert.deepStrictEqual(page.sent.map(function (event) { return event.lifecycle; }),
    ['webOSRelaunch', 'blur', 'focus', 'freeze', 'resume']);
  assert.strictEqual(page.sent[0].detail, '{"from":"sam"}');
});

test('a lost WebGL context is reported', function () {
  var page = setup();
  page.canvas.fire('webglcontextlost');
  page.canvas.fire('webglcontextrestored');
  assert.deepStrictEqual(page.sent.map(function (event) { return event.lifecycle; }), ['webglcontextlost', 'webglcontextrestored']);
});

test('window.close reports a stack before it closes', function () {
  var page = setup();
  page.win.close();
  assert.strictEqual(page.sent.length, 1);
  assert.strictEqual(page.sent[0].lifecycle, 'window.close');
  assert.ok(/Error/.test(page.sent[0].stack), 'stack captured: ' + page.sent[0].stack);
  assert.deepStrictEqual(page.closedFor, ['real close']);
});

test('a send that throws never stops the event or the close', function () {
  var closed = 0;
  var win = fakeTarget({ close: function () { closed++; } });
  LifecycleReport.install({
    window: win,
    document: fakeTarget(),
    now: function () { return 0; },
    send: function () { throw new Error('bridge down'); }
  });
  win.fire('pagehide');
  win.close();
  assert.strictEqual(closed, 1);
});

var failed = 0;
tests.forEach(function (entry) {
  try {
    entry.fn();
    console.log('ok   ' + entry.name);
  } catch (err) {
    failed++;
    console.log('FAIL ' + entry.name + '\n     ' + err.message);
  }
});
console.log((tests.length - failed) + '/' + tests.length + ' passed');
process.exit(failed ? 1 : 0);
