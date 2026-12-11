/*
 * Write_On Tactile Audio Engine
 * Zero-asset Web Audio synthesizer for subtle mechanical clicks when flipping
 * alternatives, settling phrasing, or sweeping cuts to Overflow.
 */
(function (root) {
  'use strict';

  var ctx = null;
  var enabled = true;

  function getContext() {
    if (!enabled) return null;
    if (ctx) {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try {
          ctx.resume();
        } catch (_) {
          // ignore
        }
      }
      return ctx;
    }
    var AudioCtx =
      typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AudioCtx) return null;
    try {
      ctx = new AudioCtx();
    } catch (_) {
      ctx = null;
    }
    return ctx;
  }

  function setEnabled(flag) {
    enabled = Boolean(flag);
  }

  function isEnabled() {
    return enabled;
  }

  /**
   * Soft tactile typewriter/woodblock tick when cycling alternative options.
   */
  function playTick(index) {
    var ac = getContext();
    if (!ac) return;
    try {
      var now = ac.currentTime;
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      var baseFreq = 520 + ((Number(index) || 0) % 6) * 45;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.55, now + 0.022);

      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.024);

      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.026);
    } catch (_) {
      // gracefully ignore in headless/restricted contexts
    }
  }

  /**
   * Warm two-step lock-in click when settling an alternative.
   */
  function playSettle() {
    var ac = getContext();
    if (!ac) return;
    try {
      var now = ac.currentTime;
      [440, 660].forEach(function (freq, idx) {
        var t = now + idx * 0.038;
        var osc = ac.createOscillator();
        var gain = ac.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.055, t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.055);
        osc.connect(gain);
        gain.connect(ac.destination);
        osc.start(t);
        osc.stop(t + 0.06);
      });
    } catch (_) {
      // ignore
    }
  }

  /**
   * Quiet downward brush cue when ghosting text or sweeping to Overflow.
   */
  function playSweep() {
    var ac = getContext();
    if (!ac) return;
    try {
      var now = ac.currentTime;
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(170, now + 0.065);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(now);
      osc.stop(now + 0.075);
    } catch (_) {
      // ignore
    }
  }

  var WriteOnAudio = {
    setEnabled: setEnabled,
    isEnabled: isEnabled,
    playTick: playTick,
    playSettle: playSettle,
    playSweep: playSweep
  };

  root.WriteOnAudio = WriteOnAudio;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAudio;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
