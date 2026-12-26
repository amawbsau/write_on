'use strict';

// The shortest order of events that still fails as a seed of tests/windows-any-order.test.js does, told
// as it happened. `node tests/helpers/windows-shrink.js <seed> '{"lag":12,"closes":true}'`, or
// `varied` for the options its seed gives it.
var runs = require('./windows-runs.js');

/** What is wrong with a run, in a word, or ''. */
function wrong(out) {
  function differs(held) { return JSON.stringify(held) !== JSON.stringify(out.end); }
  if (out.lost.length) return 'lost';
  if (out.writesAfter) return 'writing';
  if (differs(out.recovery)) return 'recovery';
  return out.windows.some(differs) ? 'window' : '';
}

async function result(seed, options, plan, watch) {
  try {
    return wrong(await runs.run(seed, options, plan, watch));
  } catch (err) {
    return 'threw';
  }
}

function copy(value) { return JSON.parse(JSON.stringify(value)); }

/** `plan` with each change tried and kept where the run still fails in the same way, until none is. */
async function shrink(seed, options, plan, fault) {
  var best = plan;
  async function attempt(change) {
    var next = copy(best);
    change(next);
    if (JSON.stringify(next) === JSON.stringify(best) || await result(seed, options, copy(next)) !== fault) return false;
    best = next;
    return true;
  }
  async function without(name) {
    for (var size = Math.max(1, best[name].length >> 1); size; size >>= 1) {
      for (var i = 0; i < best[name].length;) {
        var from = i;
        if (!await attempt(function (p) { p[name].splice(from, size); })) i += size;
      }
    }
  }
  async function simpler(i) {
    await attempt(function (p) { if (p.steps[i].move === 'typeAndSave') p.steps[i].move = 'type'; });
    for (var ms of [0, 1, 20, best.steps[i].pause >> 1]) {
      if (ms < best.steps[i].pause && await attempt(function (p) { p.steps[i].pause = ms; })) return;
    }
  }
  for (var was = ''; was !== JSON.stringify(best);) {
    was = JSON.stringify(best);
    await without('steps');
    for (var i = 0; i < best.steps.length; i += 1) await simpler(i);
    await without('lags');
    await without('full');
    for (var name of ['lags', 'full']) {
      for (var n = 0; n < best[name].length; n += 1) await attempt(function (p) { p[name][n] = 0; });
    }
  }
  return best;
}

/** Tells what each window does, stores and is given, with the words of each draft. */
function tell(world) {
  function say(text) { console.log(String(world.now() - 1000000).padStart(6) + '  ' + text); }
  function drafts(docs) {
    return docs.map(function (d) {
      var m = d.meta;
      return d.id + '@' + Math.max(d.editedAt - 1000000, 0) + '/' + Math.max(d.updatedAt - 1000000, 0) + '[' + d.title + ': ' + d.blocks[1].variants[0].trim().replace(/ +/g, ' ') + ']' +
        (m.folder || '') + (m.finished ? ' finished' : '') + (m.deletedAt ? ' deleted' : '');
    }).join('  ');
  }
  ['local', 'db'].forEach(function (name) {
    var value = world[name];
    Object.defineProperty(world, name, {
      get: function () { return value; },
      set: function (raw) {
        if (raw !== value) say('  ' + name + ' = ' + drafts(JSON.parse(raw).docs));
        value = raw;
      }
    });
  });
  function watched(win, n) {
    ['app.saveToStorage', 'hear'].forEach(function (what) {
      var on = what === 'hear' ? win : win.app;
      var name = what.split('.').pop();
      var real = on[name];
      on[name] = function (event) {
        var had = drafts(win.state.docs);
        var out = real.apply(null, arguments);
        var has = drafts(win.state.docs);
        if (!win.gone) say('window ' + n + (win.busy ? ' (busy)' : '') + (name === 'hear' ? ' hears ' + event : ' saves') + (had === has && name === 'hear' ? '' : ': ' + has));
        return out;
      };
    });
  }
  var open = world.open;
  world.open = function () {
    var win = open();
    var n = world.windows.length - 1;
    say('window ' + n + ' opens: ' + drafts(win.state.docs));
    watched(win, n);
    return win;
  };
}

async function main(seed, given) {
  var options = given === 'varied' ? runs.varied(seed) : JSON.parse(given || '{}');
  var plan = (await runs.run(seed, options)).plan;
  var fault = await result(seed, options, copy(plan));
  console.log('seed ' + seed + ' ' + JSON.stringify(options) + ': ' + (fault || 'nothing wrong'));
  if (!fault) return;
  var best = await shrink(seed, options, plan, fault);
  console.log(best.steps.map(function (s) { return JSON.stringify(s); }).join('\n') + '\n' + JSON.stringify({ lags: best.lags, full: best.full }));
  await result(seed, options, copy(best), tell);
}

if (require.main === module) main(Number(process.argv[2]), process.argv[3]);
