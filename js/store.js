/**
 * LocalStorage adapter for NetSentinel. Never sends data anywhere.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(require("./netsentinel.js"));
  } else {
    root.NetSentinelStore = factory(root.NetSentinel);
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (NS) {
  "use strict";

  var KEY = "netsentinel.v1";

  function createStore(storage) {
    var memory = {};
    var backend = storage;
    if (!backend) {
      backend = {
        getItem: function (k) {
          return Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null;
        },
        setItem: function (k, v) {
          memory[k] = String(v);
        },
        removeItem: function (k) {
          delete memory[k];
        }
      };
    }

    function load() {
      var raw = backend.getItem(KEY);
      if (!raw) return NS.defaultState();
      var parsed = NS.parseState(raw);
      if (!parsed.ok) return NS.defaultState();
      return parsed.state;
    }

    function save(state) {
      var next = state || NS.defaultState();
      next.updatedAt = new Date().toISOString();
      backend.setItem(KEY, NS.serializeState(next));
      return next;
    }

    function clear() {
      backend.removeItem(KEY);
      return NS.defaultState();
    }

    return { key: KEY, load: load, save: save, clear: clear };
  }

  return { KEY: KEY, createStore: createStore };
});
