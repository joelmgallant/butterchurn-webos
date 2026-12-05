// Reports how the page ends: every lifecycle event the browser fires, and any
// call to window.close() with the stack that made it.
//
// The app was seen closing by itself about two minutes after launch with no
// key, no crash and no HDMI or CEC change, and its own close-on-key report
// never arrived. These reports tell a close from inside the page apart from
// one done to it from outside (WebAppMgr or sam tearing the page down).
(function (root) {
  'use strict';

  var WINDOW_EVENTS = ['pagehide', 'beforeunload', 'unload', 'blur', 'focus'];
  var DOCUMENT_EVENTS = ['visibilitychange', 'webOSRelaunch', 'freeze', 'resume'];
  var CANVAS_EVENTS = ['webglcontextlost', 'webglcontextrestored'];

  function eventDetails(event, doc) {
    var details = {};
    if (event.type === 'visibilitychange') {
      details.visibilityState = doc.visibilityState;
      details.hidden = doc.hidden;
    }
    if (typeof event.persisted === 'boolean') details.persisted = event.persisted;
    if (event.detail !== undefined) {
      try { details.detail = JSON.stringify(event.detail); } catch (err) { details.detail = String(event.detail); }
    }
    return details;
  }

  function install(options) {
    var win = options.window;
    var doc = options.document;
    var startMs = options.now();

    function report(name, details) {
      var secondsUp = Math.round((options.now() - startMs) / 100) / 10;
      try {
        options.send(Object.assign({ lifecycle: name, secondsUp: secondsUp }, details || {}));
      } catch (err) { /* reporting must never change how the page behaves */ }
    }

    function listen(target, eventNames) {
      if (!target) return;
      eventNames.forEach(function (eventName) {
        target.addEventListener(eventName, function (event) { report(eventName, eventDetails(event, doc)); });
      });
    }

    listen(win, WINDOW_EVENTS);
    listen(doc, DOCUMENT_EVENTS);
    listen(options.canvas, CANVAS_EVENTS);

    var realClose = win.close;
    win.close = function () {
      report('window.close', { stack: String(new Error('window.close called').stack).slice(0, 600) });
      return realClose.apply(win, arguments);
    };
  }

  var api = { install: install };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LifecycleReport = api;
})(this);
