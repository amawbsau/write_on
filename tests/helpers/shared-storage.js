'use strict';

// One localStorage between several jsdom windows, as a browser's tabs share it. Each window writes to
// its own view at once; the others see the value, and get their storage event, a moment later. With
// `lag` (ms, or a function giving them) the moment is that of Chromium's processes: until its own write
// has landed a window keeps its own value, so two may write without having seen each other.
//
//   var shared = sharedStorage({ lag: 0 });
//   appDom.open({ beforeParse: function (win) { shared.install(win); } });
//   shared.data       what is stored, by key
//   shared.writes     how often each key was written
//   shared.limit      the longest value that fits: setItem throws for a longer one
//   shared.leave(win) the window is closed: it writes and hears nothing more
function sharedStorage(options) {
  var opts = options || {};
  var shared = { data: Object.assign({}, opts.data), writes: {}, limit: Infinity };
  var members = [];

  function lag() { return typeof opts.lag === 'function' ? opts.lag() : opts.lag || 0; }

  function tell(member, key, value, old) {
    if (member.gone) return;
    if (!member.pending[key]) set(member.view, key, value);
    var ev = new member.win.StorageEvent('storage', { key: key, newValue: value, oldValue: old });
    setTimeout(function () { if (!member.gone) member.win.dispatchEvent(ev); }, 0);
  }

  function set(view, key, value) {
    if (value === null) delete view[key];
    else view[key] = value;
  }

  function land(from, key, value) {
    var old = key in shared.data ? shared.data[key] : null;
    from.pending[key] -= 1;
    set(shared.data, key, value);
    shared.writes[key] = (shared.writes[key] || 0) + 1;
    if (old === value) return;
    members.forEach(function (member) { if (member !== from) tell(member, key, value, old); });
  }

  function write(member, key, value) {
    set(member.view, key, value);
    member.pending[key] = (member.pending[key] || 0) + 1;
    var ms = lag();
    // In the order written: a later write never lands before an earlier one of the same window.
    member.at = Math.max(member.at, Date.now() + ms);
    if (!opts.lag) land(member, key, value);
    else setTimeout(land, member.at - Date.now(), member, key, value);
  }

  shared.install = function (win) {
    var member = { win: win, view: Object.assign({}, shared.data), pending: {}, at: 0, gone: false };
    members.push(member);
    var proto = win.Storage.prototype;
    var own = { getItem: proto.getItem, setItem: proto.setItem, removeItem: proto.removeItem };
    function wrap(name, here) {
      proto[name] = function (key, value) {
        return this === win.localStorage ? here(String(key), value) : own[name].call(this, key, value);
      };
    }
    wrap('getItem', function (key) { return key in member.view ? member.view[key] : null; });
    wrap('setItem', function (key, value) {
      if (member.gone) return;
      if (String(value).length > shared.limit) throw new Error('full');
      write(member, key, String(value));
    });
    wrap('removeItem', function (key) { if (!member.gone) write(member, key, null); });
  };

  shared.leave = function (win) {
    members.forEach(function (member) { if (member.win === win) member.gone = true; });
    members = members.filter(function (member) { return member.win !== win; });
  };
  return shared;
}

module.exports = { sharedStorage: sharedStorage };
