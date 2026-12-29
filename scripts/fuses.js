'use strict';

// The fuses the packaged desktop app ships with (ADR 0087): switches inside Electron's own
// executable, set once at packaging, that a command line or the environment can't change back.
// Every fuse this Electron has is named here, so an upgrade that adds one stops the build until
// somebody decides it. tests/package.test.js reads them back from the built Write_On.exe.
var FUSES = {
  RunAsNode: false,
  EnableNodeOptionsEnvironmentVariable: false,
  EnableNodeCliInspectArguments: false,
  OnlyLoadAppFromAsar: true,
  EnableEmbeddedAsarIntegrityValidation: true, // against the hash the packager writes into the .exe
  EnableCookieEncryption: true, // the app keeps no cookie; if one is ever kept, it is encrypted
  // Stays on: with it off the page may not use localStorage, where the drafts are.
  GrantFileProtocolExtraPrivileges: true,
  LoadBrowserProcessSpecificV8Snapshot: false, // Electron's own setting: drafti.ng ships no snapshot of its own
  WasmTrapHandlers: true // Electron's own setting
};

/** Sets every fuse in an Electron executable, or throws if it has one that isn't named above. */
async function setFuses(executable) {
  var lib = await import('@electron/fuses');
  var config = { version: lib.FuseVersion.V1, strictlyRequireAllFuses: true };
  Object.keys(FUSES).forEach(function (name) { config[lib.FuseV1Options[name]] = FUSES[name]; });
  await lib.flipFuses(executable, config);
}

module.exports = { FUSES: FUSES, setFuses: setFuses };
