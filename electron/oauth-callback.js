'use strict';

// The desktop app's side of signing in to LinkedIn (ADR 0087): what the small server on this
// computer answers when the browser comes back. The page makes the sign-in's state (publishing.js)
// and puts it in LinkedIn's address; main reads it from there and takes only a return that carries
// the same one. Any other request is refused and the wait goes on.
var crypto = require('crypto');

var CALLBACK = 'http://127.0.0.1:43821/linkedin/callback';
var SHORTEST_STATE = 32;

/** The state a LinkedIn sign-in address carries, or null for another address or a state too short to be one. */
function stateOf(authUrl) {
  if (!URL.canParse(authUrl)) return null;
  var url = new URL(authUrl);
  if (url.protocol !== 'https:' || url.host !== 'www.linkedin.com' || !url.pathname.startsWith('/oauth/')) return null;
  var state = url.searchParams.get('state') || '';
  return state.length >= SHORTEST_STATE ? state : null;
}

function digest(text) {
  return crypto.createHash('sha256').update(text).digest();
}

function sameState(a, b) {
  return crypto.timingSafeEqual(digest(a), digest(b));
}

function escaped(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

function page(title, words) {
  return '<!doctype html><html><body style="font-family:Georgia,serif;background:#faf8f5;color:#1c1b18;padding:48px;text-align:center;">' +
    '<h2>' + title + '</h2><p>' + escaped(words) + '</p></body></html>';
}

function refused(status, words) {
  return { status: status, type: 'text/plain; charset=utf-8', body: words };
}

/** What a return that is this sign-in's says: LinkedIn's error, no code, or the code. */
function returned(query, state) {
  var error = query.get('error_description') || query.get('error');
  if (error) return { title: 'LinkedIn Authorization Cancelled', words: error, error: 'LinkedIn OAuth error: ' + error };
  var code = query.get('code');
  if (!code) return { title: 'LinkedIn Authorization Cancelled', words: 'LinkedIn sent no code.', error: 'LinkedIn callback did not contain an authorization code.' };
  return {
    title: 'drafti.ng Connected to LinkedIn',
    words: 'You can close this browser tab and return to drafti.ng.',
    result: { code: code, state: state, redirectUri: CALLBACK }
  };
}

/**
 * The answer to one request to the callback server: { status, type, body }, and, when it is this
 * sign-in's return, `result` ({ code, state, redirectUri }) or `error`. Neither: keep waiting.
 */
function answer(requestUrl, state) {
  if (!URL.canParse(requestUrl, CALLBACK)) return refused(400, 'Bad request');
  var url = new URL(requestUrl, CALLBACK);
  if (url.pathname !== '/linkedin/callback') return refused(404, 'Not found');
  if (!sameState(url.searchParams.get('state') || '', state)) return refused(400, 'This is not the sign-in drafti.ng is waiting for.');
  var r = returned(url.searchParams, state);
  return { status: 200, type: 'text/html; charset=utf-8', body: page(r.title, r.words), result: r.result, error: r.error };
}

module.exports = { stateOf: stateOf, answer: answer };
