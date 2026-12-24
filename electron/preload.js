'use strict';

var electron = require('electron');
var contextBridge = electron.contextBridge;
var ipcRenderer = electron.ipcRenderer;

contextBridge.exposeInMainWorld('electronAPI', {
  openFile: function () {
    return ipcRenderer.invoke('writeon:openFile');
  },
  saveFile: function (payload) {
    return ipcRenderer.invoke('writeon:saveFile', payload);
  },
  exportFile: function (payload) {
    return ipcRenderer.invoke('writeon:exportFile', payload);
  },
  // ADR 0057: which file the draft shown is kept in; main keeps it only if it read or wrote it this session.
  activeFile: function (filePath) {
    return ipcRenderer.invoke('writeon:activeFile', filePath);
  },
  showInFolder: function () {
    return ipcRenderer.invoke('writeon:showInFolder');
  },
  loadChangedFile: function () {
    return ipcRenderer.invoke('writeon:loadChangedFile');
  },
  onFileChanged: function (callback) {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('writeon:file-changed', function (_ev, data) {
      callback(data);
    });
  },
  aiRequest: function (url, options) {
    return ipcRenderer.invoke('writeon:aiRequest', { url: url, options: options });
  },
  httpRequest: function (url, options) {
    return ipcRenderer.invoke('writeon:httpRequest', { url: url, options: options });
  },
  openExternal: function (url) {
    return ipcRenderer.invoke('writeon:openExternal', url);
  },
  startLinkedinOAuth: function (payload) {
    return ipcRenderer.invoke('writeon:startLinkedinOAuth', payload);
  },
  readClipboardText: function () {
    return ipcRenderer.invoke('writeon:readClipboardText');
  },
  writeClipboardText: function (text) {
    return ipcRenderer.invoke('writeon:writeClipboardText', text);
  },
  showNativeContextMenu: function (payload) {
    return ipcRenderer.invoke('writeon:showNativeContextMenu', payload);
  },
  addSpellWord: function (word) {
    return ipcRenderer.invoke('writeon:addSpellWord', word);
  },
  setSpellcheck: function (enabled) {
    return ipcRenderer.invoke('writeon:setSpellcheck', Boolean(enabled));
  },
  spelling: function () {
    return ipcRenderer.invoke('writeon:spelling');
  },
  setSpellLanguages: function (codes) {
    return ipcRenderer.invoke('writeon:setSpellLanguages', codes);
  },
  about: function () {
    return ipcRenderer.invoke('writeon:about');
  },
  onSpellcheckContext: function (callback) {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('writeon:spellcheck-context', function (_ev, data) {
      callback(data);
    });
  },
  // ADR 0060: the menu bar as the command registry describes it. Data only: labels, shortcuts, command ids, ticks.
  setMenu: function (menu) {
    return ipcRenderer.invoke('writeon:setMenu', menu);
  },
  windowAction: function (action, payload) {
    return ipcRenderer.invoke('writeon:windowAction', { action: action, payload: payload });
  },
  onSystemScheme: function (callback) {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('writeon:system-scheme', function (_ev, data) {
      callback(data);
    });
  },
  onMenuAction: function (callback) {
    if (typeof callback !== 'function') return;
    ipcRenderer.on('writeon:menu-action', function (_ev, action) {
      callback(action);
    });
  }
});
