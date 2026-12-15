'use strict';

// The `land` commit status (docs/adr/0018, after MUAM's ADR 0093): whether a pull request has
// been handed on. A session ends when it hands its pull request on: the proof passing, a
// `## Handover` section in the description, the pull request marked ready, one message to the
// orchestrator. This sets `land` on the head so the orchestrator can see that at a glance. It is
// advice, not a merge gate: the orchestrator still reviews every diff and merges.
//
//   pending  while a draft, or labelled needs-owner;
//   failure  if the handover is missing or incomplete, or the pull request names no stream issue;
//   success  otherwise.
//
// .github/workflows/land.yml runs the default branch's copy, so a pull request can't change how
// it is judged. It reads only the event: node scripts/land.js (GITHUB_EVENT_PATH, GITHUB_TOKEN).
var fs = require('fs');

var CONTEXT = 'land';
var QUESTION_LABEL = 'needs-owner';
var HEADINGS = ['Done', 'What a user can now do', 'Next slice', 'Open questions'];
var DESCRIPTION = 140; // GitHub cuts a status's description there

/** The text of the `## Handover` section, up to the next level-2 heading, or null. */
function handoverSection(body) {
  var start = /^## Handover[ \t]*$/m.exec(body);
  if (!start) return null;
  var rest = body.slice(start.index + start[0].length);
  var next = /^## /m.exec(rest);
  return next ? rest.slice(0, next.index) : rest;
}

/** What a level-3 part of the handover says, or null when the heading is missing. */
function part(section, heading) {
  var start = new RegExp('^### ' + heading + '[ \\t]*$', 'm').exec(section);
  if (!start) return null;
  var rest = section.slice(start.index + start[0].length);
  var next = /^#{1,3} /m.exec(rest);
  return (next ? rest.slice(0, next.index) : rest).trim();
}

/** Why the description's handover is not complete (empty when it is). */
function handoverProblems(body) {
  var section = handoverSection(body);
  if (section === null) return ['no "## Handover" section'];
  var problems = [];
  HEADINGS.forEach(function (heading) {
    var text = part(section, heading);
    if (text === null) problems.push('the handover has no "### ' + heading + '"');
    else if (!text) problems.push('the handover\'s "### ' + heading + '" is empty');
  });
  return problems;
}

/** The stream issue a pull request names ("stream #55", "stream (#21)", "Stream: #23"), or null. */
function streamOf(title, body) {
  var named = /\bstream\b[^#\n]{0,40}#(\d+)/i.exec(title + '\n' + body);
  return named ? Number(named[1]) : null;
}

function cut(text) {
  return text.length <= DESCRIPTION ? text : text.slice(0, DESCRIPTION - 1) + '…';
}

/** The verdict on a pull request (the event's `pull_request`): { state, description }. */
function verdict(pr) {
  var labels = (pr.labels || []).map(function (l) { return l.name; });
  if (pr.draft) return { state: 'pending', description: 'a draft: its session hands it on by marking it ready' };
  if (labels.indexOf(QUESTION_LABEL) !== -1) return { state: 'pending', description: 'waiting for the owner\'s answer (needs-owner)' };
  var body = pr.body || '';
  var problems = handoverProblems(body);
  if (streamOf(pr.title || '', body) === null) problems.push('it names no stream issue ("stream #N")');
  if (problems.length) return { state: 'failure', description: cut(problems.join('; ')) };
  return { state: 'success', description: 'handed on: the orchestrator reviews and merges it' };
}

/** The commit status to post: the head's sha and the request body. */
function status(pr, runUrl) {
  var v = verdict(pr);
  var body = { state: v.state, context: CONTEXT, description: v.description };
  if (runUrl) body.target_url = runUrl;
  return { sha: pr.head.sha, body: body };
}

/** Post the status for this event; 0 when GitHub took it. */
async function run(event, env, fetchFn) {
  var pr = event.pull_request;
  if (!pr || !pr.head) {
    console.error('Land: the event has no pull request');
    return 1;
  }
  var s = status(pr, env.RUN_URL);
  var api = env.GITHUB_API_URL || 'https://api.github.com';
  var res = await fetchFn(api + '/repos/' + env.GITHUB_REPOSITORY + '/statuses/' + s.sha, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + env.GITHUB_TOKEN,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(s.body)
  });
  console.log('Land: #' + pr.number + ' ' + s.body.state + ', ' + s.body.description);
  if (res.ok) return 0;
  console.error('Land: GitHub refused the status (' + res.status + '): ' + (await res.text()));
  return 1;
}

if (require.main === module) {
  var event = JSON.parse(fs.readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  run(event, process.env, fetch).then(function (code) { process.exitCode = code; });
}

module.exports = { verdict: verdict, status: status, run: run, streamOf: streamOf, handoverProblems: handoverProblems, CONTEXT: CONTEXT };
