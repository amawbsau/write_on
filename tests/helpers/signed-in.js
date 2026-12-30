'use strict';

// A Chromium page signed in on a stand-in for the hosted app, for journeys about what only it offers (Publish):
// the page's /api/ requests are answered by the jsdom journeys' stand-in (fake-drafts-server.js). Call it before
// page.goto, and wait for the account with accountReady(page) after. The real server: hostedApp() in chromium.js.

var fakeServer = require('./fake-drafts-server.js').fakeServer;

async function signedIn(page) {
  var server = fakeServer({ id: 'u1', name: 'Writer', admin: false });
  await page.route('**/api/**', async function (route) {
    var request = route.request();
    var url = new URL(request.url());
    var answer = await server.fetch(url.pathname + url.search, { method: request.method(), headers: request.headers(), body: request.postData() || undefined });
    await route.fulfill({ status: answer.status, contentType: 'application/json', body: await answer.text() });
  });
  return server;
}

/** Once the page knows who is signed in. */
function accountReady(page) {
  return page.evaluate(function () { return window.WriteOnApp.getState().accountReady; });
}

module.exports = { signedIn: signedIn, accountReady: accountReady };
