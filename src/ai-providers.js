/*
 * Write_On's AI provider adapters (BYOK; stream #187, core-split; ADR 0040): for Anthropic, OpenAI,
 * Azure OpenAI, Gemini and Ollama, the request each is sent, how its reply and its model list are
 * read, the short model names each knows, and the retry with another model when one is gone.
 * The calls the page makes (alternatives, trims, a text or a reply for its own prompts) send only
 * the active, unghosted prose. The network is src/transport.js; keys are the caller's, for the
 * session, and are never kept or logged here (CLAUDE.md, Boundaries).
 */
(function (root) {
  'use strict';

  var Core = sibling('WriteOnCore', './core.js');
  var OfflineTakes = sibling('WriteOnOfflineTakes', './offline-takes.js');
  var Azure = sibling('WriteOnAzureOpenAI', './azure-openai.js');
  var Transport = sibling('WriteOnTransport', './transport.js');

  /** A module the page loads before this one, or, in Node, required. */
  function sibling(name, file) {
    return root[name] || require(file);
  }

  function own(table, key) {
    return Object.prototype.hasOwnProperty.call(table, key) ? table[key] : null;
  }

  /** With no provider, or no key for one that needs it, nothing is sent. */
  function unconfigured(p) {
    return !p.provider || p.provider === 'none' || (!p.apiKey && p.provider !== 'ollama');
  }

  /* ---- Reading a model's free-text answer as a list ---- */

  function parseArray(str) {
    try {
      var parsed = JSON.parse(str);
      return Array.isArray(parsed) ? parsed : null;
    } catch (_) {
      return null; // not JSON: read as lines
    }
  }

  /** The answer as an array: all of it, or (only when all of it isn't JSON) the [...] inside it. */
  function arrayIn(str) {
    var parsed;
    try {
      parsed = JSON.parse(str);
    } catch (_) {
      var arrMatch = str.match(/\[[\s\S]*\]/);
      return arrMatch ? parseArray(arrMatch[0]) : null;
    }
    return Array.isArray(parsed) ? parsed : null;
  }

  function listLines(str) {
    return str
      .split('\n')
      .map(function (line) {
        return line.replace(/^\s*(?:[-*]|\d+[.)])\s*/, '').replace(/^["']|["']$/g, '').trim();
      })
      .filter(function (line) {
        if (!line || /^[[\]{},]+$/.test(line)) return false;
        if (/^(?:here\s+are|sure\b|alternatives?|suggestions?|options?)\b.*:\s*$/i.test(line)) return false;
        return true;
      })
      .slice(0, 10);
  }

  /** A model's answer as a list: its JSON array (fenced or not, or inside prose), else its lines. */
  function parseJsonArrayFromLlm(rawText) {
    var str = String(rawText || '').trim();
    var fence = str.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fence) str = fence[1].trim();
    return arrayIn(str) || listLines(str);
  }

  /* ---- Models ---- */

  var PROVIDER_MODEL_PRESETS = {
    anthropic: [
      { id: 'claude-sonnet-4-6', label: 'Claude Sonnet 4.6 (Recommended)' },
      { id: 'claude-opus-4-6', label: 'Claude Opus 4.6' },
      { id: 'claude-haiku-4-5', label: 'Claude Haiku 4.5 (Fast)' },
      { id: 'claude-sonnet-4-5', label: 'Claude Sonnet 4.5' },
      { id: 'claude-opus-4-5', label: 'Claude Opus 4.5' }
    ],
    openai: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini (Recommended)' },
      { id: 'gpt-4o', label: 'GPT-4o' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
      { id: 'gpt-4.1', label: 'GPT-4.1' }
    ],
    gemini: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Recommended)' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' }
    ],
    ollama: [
      { id: 'llama3.2', label: 'Llama 3.2' },
      { id: 'llama3.1', label: 'Llama 3.1' },
      { id: 'mistral', label: 'Mistral' }
    ]
  };

  /** Each provider's short model names (lower case, spaces and underscores as hyphens); '' is its default. */
  var MODEL_ALIASES = {
    anthropic: {
      '': 'claude-sonnet-4-6', 'default': 'claude-sonnet-4-6', sonnet: 'claude-sonnet-4-6', 'claude-sonnet': 'claude-sonnet-4-6', 'sonnet-4': 'claude-sonnet-4-6',
      opus: 'claude-opus-4-6', 'claude-opus': 'claude-opus-4-6', 'opus-4': 'claude-opus-4-6',
      haiku: 'claude-haiku-4-5', 'claude-haiku': 'claude-haiku-4-5', 'haiku-4': 'claude-haiku-4-5'
    },
    openai: { '': 'gpt-4o-mini', 'default': 'gpt-4o-mini', mini: 'gpt-4o-mini', '4o-mini': 'gpt-4o-mini', '4o': 'gpt-4o', gpt4o: 'gpt-4o' },
    gemini: { '': 'gemini-2.5-flash', 'default': 'gemini-2.5-flash', flash: 'gemini-2.5-flash', pro: 'gemini-2.5-pro' },
    ollama: { '': 'llama3.2', 'default': 'llama3.2' }
  };

  /** The model id for what the writer typed: a short name becomes its id; anything else is kept, trimmed. */
  function normalizeModelAlias(provider, rawModel) {
    var raw = String(rawModel == null ? '' : rawModel).trim();
    var aliases = own(MODEL_ALIASES, provider);
    var lower = raw.toLowerCase().replace(/[\s_]+/g, '-');
    return (aliases && own(aliases, lower)) || raw;
  }

  function anthropicHeaders(apiKey) {
    return {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true'
    };
  }

  function geminiHeaders(apiKey) {
    return { 'x-goog-api-key': apiKey };
  }

  function ollamaBase(baseUrl) {
    return (baseUrl || 'http://localhost:11434').replace(/\/+$/, '');
  }

  function labelled(id, name) {
    return { id: id, label: name ? name + ' (' + id + ')' : id };
  }

  function listOf(value) {
    return Array.isArray(value) ? value : [];
  }

  function noHeaders() {
    return {};
  }

  function statusOf(res) {
    return res ? res.status : 'network';
  }

  /** The start of what a provider said, after its status, if it said anything. */
  function said(res, max, before) {
    return res && res.text ? before + res.text.slice(0, max) : '';
  }

  /** Where each provider lists its models (Load models), and how its list is read. */
  var MODEL_LISTS = {
    anthropic: {
      url: function () { return 'https://api.anthropic.com/v1/models'; },
      headers: anthropicHeaders,
      read: function (json) {
        return listOf(json.data).map(function (m) { return labelled(m.id, m.display_name); });
      }
    },
    openai: {
      url: function () { return 'https://api.openai.com/v1/models'; },
      headers: function (apiKey) { return { authorization: 'Bearer ' + apiKey }; },
      read: function (json) {
        return listOf(json.data)
          .filter(function (m) {
            return (
              m &&
              typeof m.id === 'string' &&
              /^(gpt-|o1|o3|o4|chatgpt-)/i.test(m.id) &&
              !/(tts|whisper|dall-e|embedding|moderation|realtime|audio|transcribe)/i.test(m.id)
            );
          })
          .sort(function (a, b) { return a.id.localeCompare(b.id); })
          .map(function (m) { return { id: m.id, label: m.id }; });
      }
    },
    gemini: {
      headers: geminiHeaders,
      url: function () { return 'https://generativelanguage.googleapis.com/v1beta/models'; },
      read: function (json) {
        return listOf(json.models)
          .filter(function (m) {
            return m && Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.indexOf('generateContent') !== -1;
          })
          .map(function (m) { return labelled(String(m.name || '').replace(/^models\//, ''), m.displayName); });
      }
    },
    ollama: {
      headers: noHeaders,
      url: function (p) { return ollamaBase(p.baseUrl) + '/api/tags'; },
      read: function (json) {
        return listOf(json.models).map(function (m) { return { id: m.name, label: m.name }; });
      }
    }
  };

  /** The models a provider offers this key, as [{ id, label }]; [] for no provider. */
  async function fetchProviderModels(cfg, transportFn) {
    var p = cfg || {};
    var provider = p.provider || 'none';
    var transport = transportFn || Transport.aiRequest;
    if (provider === 'azure') return fetchAzureDeployments(p, transport);
    var lister = own(MODEL_LISTS, provider);
    if (!lister) return [];

    var res = await transport(lister.url(p), { method: 'GET', headers: lister.headers(p.apiKey || '') });
    if (!res || !res.ok) throw new Error('Could not load models (' + statusOf(res) + ')' + said(res, 140, ': '));
    return lister.read(JSON.parse(res.text));
  }

  /**
   * Azure OpenAI's deployments (W15), for Load models: listed where the resource's API version
   * still offers the list; otherwise the writer types the deployment's name, and the error says so.
   */
  async function fetchAzureDeployments(p, transport) {
    var url = Azure.modelsUrl(p.azure);
    var res = await transport(url, { method: 'GET', headers: Azure.headers(p.apiKey || '') });
    if (!res || !res.ok) {
      throw new Error(
        'Azure didn’t list your deployments (' + statusOf(res) + '). Type your deployment’s name instead.'
      );
    }
    return Azure.deployments(JSON.parse(res.text));
  }

  /* ---- A provider's request and reply ---- */

  /*
   * Reading a provider's reply (WH12b). A current Claude model may send `thinking` blocks before
   * its text, and a Gemini model may send thought parts: the answer is the first text block or part
   * that isn't thinking. A reply that stopped at its token limit is cut off: its text is unfinished.
   */
  function isClaudeText(block) {
    return typeof block.text === 'string' && (!block.type || block.type === 'text');
  }

  function isGeminiAnswer(part) {
    return typeof part.text === 'string' && !part.thought;
  }

  function firstText(blocks, isAnswer) {
    var hit = (Array.isArray(blocks) ? blocks : []).filter(function (b) { return b && isAnswer(b); })[0];
    return hit ? hit.text : '';
  }

  function firstChoice(json) {
    return json && Array.isArray(json.choices) ? json.choices[0] : null;
  }

  function firstCandidate(json) {
    return json && Array.isArray(json.candidates) ? json.candidates[0] : null;
  }

  function jsonPost(headers, body) {
    return { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, headers), body: JSON.stringify(body) };
  }

  /** OpenAI's chat completion, as OpenAI and Azure OpenAI both take it: the URL and key header differ. */
  function openAiChatCall(url, keyHeaders, model, systemPrompt, userPrompt) {
    return {
      resolvedModel: model,
      url: url,
      options: jsonPost(keyHeaders, {
        model: model,
        temperature: 0.7,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      }),
      extractText: function (json) {
        var choice = firstChoice(json);
        return choice && choice.message ? choice.message.content : '';
      },
      cutOff: function (json) {
        var choice = firstChoice(json);
        return Boolean(choice) && choice.finish_reason === 'length';
      }
    };
  }

  /** Each provider's request for a system and a user prompt: c is { cfg, apiKey, model, baseUrl }. */
  var PROVIDER_CALLS = {
    anthropic: function (c, systemPrompt, userPrompt) {
      return {
        resolvedModel: c.model,
        url: 'https://api.anthropic.com/v1/messages',
        options: jsonPost(anthropicHeaders(c.apiKey), {
          model: c.model,
          max_tokens: c.cfg.maxTokens || 512,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }]
        }),
        extractText: function (json) {
          return firstText(json && json.content, isClaudeText);
        },
        cutOff: function (json) {
          return Boolean(json) && json.stop_reason === 'max_tokens';
        }
      };
    },
    openai: function (c, systemPrompt, userPrompt) {
      return openAiChatCall('https://api.openai.com/v1/chat/completions', { authorization: 'Bearer ' + c.apiKey }, c.model, systemPrompt, userPrompt);
    },
    azure: function (c, systemPrompt, userPrompt) {
      // OpenAI's request and reply at the writer's own resource (W15): the model is the deployment.
      var url = Azure.chatUrl(c.cfg.azure, c.model);
      return openAiChatCall(url, Azure.headers(c.apiKey), Azure.deployment(c.model), systemPrompt, userPrompt);
    },
    gemini: function (c, systemPrompt, userPrompt) {
      return {
        resolvedModel: c.model,
        url:
          'https://generativelanguage.googleapis.com/v1beta/models/' +
          encodeURIComponent(c.model) +
          ':generateContent',
        options: jsonPost(geminiHeaders(c.apiKey), {
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }]
        }),
        extractText: function (json) {
          var cand = firstCandidate(json);
          return firstText(cand && cand.content && cand.content.parts, isGeminiAnswer);
        },
        cutOff: function (json) {
          var cand = firstCandidate(json);
          return Boolean(cand) && cand.finishReason === 'MAX_TOKENS';
        }
      };
    },
    ollama: function (c, systemPrompt, userPrompt) {
      return {
        resolvedModel: c.model,
        url: ollamaBase(c.baseUrl) + '/api/chat',
        options: jsonPost({}, {
          model: c.model,
          stream: false,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        }),
        extractText: function (json) {
          return json && json.message ? json.message.content : '';
        },
        cutOff: function (json) {
          return Boolean(json) && json.done_reason === 'length';
        }
      };
    }
  };

  /** The request for a provider: { resolvedModel, url, options, extractText, cutOff }, or null for none. */
  function buildProviderHttpCall(cfg, systemPrompt, userPrompt) {
    var c = cfg || {};
    var provider = c.provider || 'none';
    var build = own(PROVIDER_CALLS, provider);
    if (!build) return null;
    return build({
      cfg: c,
      apiKey: c.apiKey || '',
      model: normalizeModelAlias(provider, c.model || ''),
      baseUrl: c.baseUrl || ''
    }, systemPrompt, userPrompt);
  }

  /* ---- When a model is gone (404): another of the same family ---- */

  /** The family words a requested model is matched by, in order, per provider. */
  var RECOVERY_KEYWORDS = {
    anthropic: ['opus', 'haiku', 'sonnet'],
    gemini: ['pro', 'flash'],
    openai: ['mini', '4o']
  };

  var ANTHROPIC_STATIC_FALLBACKS = {
    opus: ['claude-opus-4-5', 'claude-opus-4-1-20250805', 'claude-opus-4-20250514'],
    sonnet: ['claude-sonnet-4-5', 'claude-sonnet-4-20250514'],
    haiku: ['claude-3-5-haiku-20241022']
  };

  var MODEL_RECOVERY_CACHE = {};

  function familyOf(provider, hint) {
    var words = own(RECOVERY_KEYWORDS, provider) || [];
    return words.filter(function (w) { return hint.indexOf(w) !== -1; })[0] || '';
  }

  /** The first live model, other than the one tried, whose id holds the family, else the hint, else any. */
  function liveCandidate(liveModels, attemptedModel, keyword, hint) {
    var others = liveModels.filter(function (m) { return m.id !== attemptedModel; });
    var holding = function (word) {
      return word ? others.filter(function (m) { return m.id.toLowerCase().indexOf(word) !== -1; })[0] : null;
    };
    return holding(keyword) || holding(hint) || others[0] || null;
  }

  function pickRecoveredModelCandidates(provider, requestedModel, attemptedModel, liveModels) {
    var hint = String(requestedModel || attemptedModel || '').toLowerCase();
    var keyword = familyOf(provider, hint);
    var hasLive = Array.isArray(liveModels) && liveModels.length > 0;
    var candidates = [];

    var matched = hasLive ? liveCandidate(liveModels, attemptedModel, keyword, hint) : null;
    if (matched) candidates.push(matched.id);

    if (provider === 'anthropic' && !hasLive) {
      (own(ANTHROPIC_STATIC_FALLBACKS, keyword) || []).forEach(function (id) {
        if (id !== attemptedModel && candidates.indexOf(id) === -1) candidates.push(id);
      });
    }
    return candidates;
  }

  /** A provider's reply as the callers read it: its JSON, its text, the model, whether it was cut off. */
  function readReply(spec, text) {
    var json = JSON.parse(text);
    return {
      parsedJson: json,
      contentText: spec.extractText(json),
      usedModel: spec.resolvedModel,
      cutOff: spec.cutOff(json)
    };
  }

  /** A recovered model is remembered per provider, the key's last six characters, and the name asked for. */
  function recoveryKey(provider, apiKey, rawRequested) {
    var keySuffix = apiKey ? String(apiKey).slice(-6) : '';
    return provider + '::' + keySuffix + '::' + rawRequested.toLowerCase();
  }

  async function liveModelsOf(p, transport) {
    try {
      return await fetchProviderModels(p, transport);
    } catch (_) {
      return [];
    }
  }

  /** After a 404: each candidate in turn; the first that answers is remembered for this key and name. */
  async function recover(call, reqSpec) {
    var liveModels = await liveModelsOf(call.p, call.transport);
    var candidates = pickRecoveredModelCandidates(call.provider, call.rawRequested, reqSpec.resolvedModel, liveModels);
    for (var c = 0; c < candidates.length; c += 1) {
      var retrySpec = buildProviderHttpCall(Object.assign({}, call.p, { model: candidates[c] }), call.systemPrompt, call.userPrompt);
      var retryRes = await call.transport(retrySpec.url, retrySpec.options);
      if (retryRes && retryRes.ok) {
        MODEL_RECOVERY_CACHE[call.cacheKey] = retrySpec.resolvedModel;
        return readReply(retrySpec, retryRes.text);
      }
    }
    throw new Error(
      'Model "' + reqSpec.resolvedModel + '" was not found for ' + call.provider +
        '. Click "Load models" in Settings to pick an available model.'
    );
  }

  function callOf(params, systemPrompt, userPrompt, transportFn) {
    var p = params || {};
    var provider = p.provider || 'none';
    var rawRequested = String(p.model || '').trim();
    return {
      p: p, provider: provider, rawRequested: rawRequested, cacheKey: recoveryKey(provider, p.apiKey, rawRequested),
      systemPrompt: systemPrompt, userPrompt: userPrompt, transport: transportFn || Transport.aiRequest
    };
  }

  /** The reply read; a missing model retried (not on Azure, where the writer chose the deployment, W15); else the error. */
  function settle(call, reqSpec, res) {
    if (res && res.ok) return readReply(reqSpec, res.text);
    if (res && res.status === 404 && call.provider !== 'azure') return recover(call, reqSpec);
    throw new Error('AI provider error (' + statusOf(res) + '): ' + (said(res, 180, '') || 'No response'));
  }

  /**
   * One request to the writer's provider: { parsedJson, contentText, usedModel, cutOff }, or null
   * with no provider. A missing model is retried with another of its family (not on Azure, where
   * the writer chose the deployment, W15); any other failure throws with the provider's status.
   */
  async function executeProviderCall(params, systemPrompt, userPrompt, transportFn) {
    var call = callOf(params, systemPrompt, userPrompt, transportFn);
    var initialModel = MODEL_RECOVERY_CACHE[call.cacheKey] || normalizeModelAlias(call.provider, call.rawRequested);
    var reqSpec = buildProviderHttpCall(Object.assign({}, call.p, { model: initialModel }), systemPrompt, userPrompt);
    if (!reqSpec) return null;
    return settle(call, reqSpec, await call.transport(reqSpec.url, reqSpec.options));
  }

  /* ---- The page's calls ---- */

  var LEVEL_GUIDANCE = {
    word: 'Provide drop-in replacement words (or tight 1-2 word equivalents) that fit the grammar, tense, part of speech, and tone at the <<...>> position.',
    sentence: 'Provide alternative sentence rephrasings that carry distinct rhythm or framing while fitting the surrounding paragraphs.',
    paragraph: 'Provide distinct paragraph-level rewrites that vary cadence, opening, or structure while advancing the same section.',
    phrase: 'Provide tight, natural phrase replacements that drop cleanly into the <<...>> slot.'
  };

  /** The current text and the options already in the stack, cleaned, once each: never to be suggested again. */
  function avoidListOf(cleanTarget, existingOptions) {
    var seen = {};
    var list = [];
    [cleanTarget].concat(Array.isArray(existingOptions) ? existingOptions : []).forEach(function (val) {
      var c = Core.stripMarkdownFormatting(String(val || '').trim());
      var key = OfflineTakes.normalizeAltComparisonKey(c);
      if (c && key && !seen[key]) {
        seen[key] = true;
        list.push(c);
      }
    });
    return list;
  }

  function alternativesPrompt(p) {
    var lvl = p.level || OfflineTakes.inferAlternativeLevel(p.targetText, 'inline');
    var cleanTarget = Core.stripMarkdownFormatting(String(p.targetText || '').trim());
    var avoidList = avoidListOf(cleanTarget, p.existingOptions);
    var system =
      'You are an editorial assistant inside drafti.ng. ' +
      'Study the surrounding prose and section context carefully (where <<...>> marks the target inside its sentence and neighboring paragraphs). ' +
      (own(LEVEL_GUIDANCE, lvl) || LEVEL_GUIDANCE.phrase) + ' ' +
      'Every suggestion MUST be genuinely different from the current text and every existing option listed. ' +
      'NEVER repeat or echo the current word/phrase (even with changed capitalization, punctuation, quotes, or wrapper labels such as "(alt)" or "Take:"), and never include duplicates. ' +
      'Return ONLY a JSON array of 3 distinct strings matching how they should read in place.';

    var surrounding = String(p.surroundingText || '').trim() || cleanTarget;
    var user =
      'Level: ' + lvl +
      (p.blockType ? '\nBlock type: ' + p.blockType : '') +
      '\nCurrent target to replace: "' + cleanTarget + '"' +
      (avoidList.length > 1
        ? '\nExisting options already in stack (do NOT repeat any of these): ' + JSON.stringify(avoidList)
        : '\nDo NOT repeat "' + cleanTarget + '" or trivial variations of it.') +
      '\nSurrounding active document context (with <<...>> marking target position):\n"""\n' +
      surrounding +
      '\n"""' +
      (p.steer ? '\nAuthor direction: ' + p.steer : '') +
      '\nReturn ONLY a JSON array of 3 genuinely different replacement strings.';
    return { system: system, user: user };
  }

  /** ?? takes for a word, phrase, sentence or paragraph: the provider's three, else the offline ones. */
  async function requestAiAlternatives(params, transportFn) {
    var p = params || {};
    var offline = function () {
      return OfflineTakes.suggestOfflineAlternatives(p.targetText, p.surroundingText, p.steer, p.existingOptions);
    };
    if (unconfigured(p)) return offline();

    var prompt = alternativesPrompt(p);
    var execRes = await executeProviderCall(p, prompt.system, prompt.user, transportFn);
    if (!execRes) return offline();

    var items = OfflineTakes.filterDistinctAlternatives(
      parseJsonArrayFromLlm(execRes.contentText),
      p.targetText,
      p.existingOptions,
      3
    );
    return { alternatives: items, source: p.provider, model: execRes.usedModel };
  }

  /**
   * The provider's text for a system and a user prompt, for callers that build and read their own
   * (the starter's "Ask AI for three more", K6b). With no provider or key, nothing is sent: ''.
   */
  async function requestAiText(params, systemPrompt, userPrompt, transportFn) {
    return (await requestAiReply(params, systemPrompt, userPrompt, transportFn)).text;
  }

  /**
   * The provider's reply as { text, cutOff } (WH12b): `cutOff` when it stopped at its token limit,
   * so its text is unfinished. With no provider or key, nothing is sent: { text: '', cutOff: false }.
   */
  async function requestAiReply(params, systemPrompt, userPrompt, transportFn) {
    var p = params || {};
    var none = { text: '', cutOff: false };
    if (unconfigured(p)) return none;
    var execRes = await executeProviderCall(p, systemPrompt, userPrompt, transportFn);
    return execRes ? { text: String(execRes.contentText || ''), cutOff: execRes.cutOff } : none;
  }

  function trimProposal(item) {
    var saved = Math.max(1, Core.countWords(item.phrase) - Core.countWords(item.replacement || ''));
    return {
      id: Core.nextId('trim'),
      blockId: String(item.blockId),
      phrase: String(item.phrase),
      rawMatch: String(item.phrase),
      replacement: item.replacement ? String(item.replacement) : '',
      wordsSaved: saved,
      reason: item.reason ? String(item.reason) : 'AI tighten'
    };
  }

  function isTrimItem(item) {
    return Boolean(item) && typeof item === 'object' && Boolean(item.phrase) && Boolean(item.blockId);
  }

  /** The Lab's trims at a target percent: the provider's, else the offline engine's. */
  async function requestAiTrims(params, transportFn) {
    var p = params || {};
    // Privacy invariant: strictly build from active resolved blocks, never overflow or ghosted blocks
    var activeDoc = { blocks: Array.isArray(p.blocks) ? p.blocks : [], overflow: [] };
    var cleanBlocks = Core.resolveCleanBlocks(activeDoc);

    if (unconfigured(p)) {
      return { proposals: OfflineTakes.proposeOfflineTrims(activeDoc, p.targetPercent), source: 'offline' };
    }

    var systemPrompt =
      'You are an editor inside drafti.ng Lab. Identify specific substrings in the active prose to trim or tighten by roughly ' +
      (p.targetPercent || 20) +
      '%. Return ONLY a JSON array of objects: [{"blockId":"...","phrase":"exact substring","replacement":"","reason":"short reason"}].';

    var numbered = cleanBlocks
      .filter(function (b) { return b.type !== 'hr'; })
      .map(function (b) { return '[' + b.id + '] ' + b.text; })
      .join('\n\n');

    var execRes = await executeProviderCall(p, systemPrompt, 'Active blocks:\n\n' + numbered, transportFn);
    var proposals = parseJsonArrayFromLlm(execRes.contentText).filter(isTrimItem).map(trimProposal);
    return { proposals: proposals, source: p.provider, model: execRes.usedModel };
  }

  var WriteOnAiProviders = {
    PROVIDER_MODEL_PRESETS: PROVIDER_MODEL_PRESETS,
    MODEL_ALIASES: MODEL_ALIASES,
    normalizeModelAlias: normalizeModelAlias,
    fetchProviderModels: fetchProviderModels,
    buildProviderHttpCall: buildProviderHttpCall,
    pickRecoveredModelCandidates: pickRecoveredModelCandidates,
    executeProviderCall: executeProviderCall,
    parseJsonArrayFromLlm: parseJsonArrayFromLlm,
    requestAiAlternatives: requestAiAlternatives,
    requestAiText: requestAiText,
    requestAiReply: requestAiReply,
    requestAiTrims: requestAiTrims
  };

  root.WriteOnAiProviders = WriteOnAiProviders;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnAiProviders;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
