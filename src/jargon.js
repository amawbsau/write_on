/*
 * Write_On jargon (clear writing and marketing, slice CM4, issue #42)
 * The jargon translator: technical terms the brief's reader may not know, from a starter list of
 * building physics and Passivhaus terms plus the author's own glossary, each with a plain-English
 * gloss the author can edit. A term is asked about once a draft, at its first use, and not at all
 * where the draft explains it there ("MVHR (mechanical ventilation with heat recovery)").
 *
 * Who is asked about what: each starter term names the audiences who can be taken to know it (an
 * architect knows "U-value", a homeowner may not). A reader the brief doesn't name, or names in the
 * author's own words, is taken to be new to the subject. The author's own terms are asked of every
 * reader.
 *
 * The glosses are Write_On's own words. Setting (in writeon_settings_v1): jargonGlossary, a list
 * of { term, gloss }; a gloss there replaces the starter one. Pure: src/app.js reads the draft and
 * the settings and draws the cards.
 */
(function (root) {
  'use strict';

  var Phrase = root.WriteOnPhrasePattern || (typeof require === 'function' ? require('./phrase-pattern.js') : null);

  var MAX_TERM = 60;
  var MAX_GLOSS = 300;
  var MAX_ENTRIES = 200;

  var PRO = ['architect', 'developer', 'housing-association', 'council'];

  /** The starter list: { term, also (other spellings), gloss, knownBy (audience ids) }. */
  var STARTER = [
    {
      term: 'U-value', also: ['U value'], knownBy: PRO,
      gloss: 'How much heat escapes through one square metre of a wall, roof, floor or window for each degree ' +
        'of difference between inside and outside, in W/m²K. The lower it is, the less heat is lost.'
    },
    {
      term: 'ψ-value', also: ['psi-value', 'psi value', 'linear thermal transmittance'], knownBy: ['architect'],
      gloss: 'The extra heat lost along a junction, such as where a wall meets the floor or around a window frame, ' +
        'for each metre of its length, in W/mK. The lower it is, the less heat leaks at the joins.'
    },
    {
      term: 'χ-value', also: ['chi-value', 'chi value', 'point thermal transmittance'], knownBy: [],
      gloss: 'The extra heat lost at a single point where something crosses the insulation, such as a bracket or ' +
        'a fixing, in W/K.'
    },
    {
      term: 'thermal bridge', also: ['thermal bridging', 'cold bridge', 'cold bridging'], knownBy: PRO,
      gloss: 'A place where heat finds an easier way out through the insulation, such as a steel beam or a badly ' +
        'detailed junction. It wastes heat and can leave a cold patch inside where condensation and mould can form.'
    },
    {
      term: 'thermal bridge free', also: ['thermal-bridge-free', 'thermal bridge-free'], knownBy: [],
      gloss: 'Designed so that the junctions add almost no heat loss: for Passivhaus, each junction’s ψ-value, ' +
        'measured on the outside dimensions, is no more than 0.01 W/mK.'
    },
    {
      term: 'airtightness', also: ['air tightness', 'air-tightness'], knownBy: PRO,
      gloss: 'How well a building stops air leaking in and out through gaps and cracks. Leaks waste heat and cause ' +
        'draughts; an airtight building with good ventilation is warmer and has fresher air.'
    },
    {
      term: 'airtight layer', also: ['airtightness layer', 'airtight barrier', 'airtightness barrier', 'air barrier', 'airtight line'],
      knownBy: ['architect'],
      gloss: 'The continuous layer, such as a membrane, a board or wet plaster, that makes a building airtight. ' +
        'Every pipe, cable and joint that passes through it has to be sealed.'
    },
    {
      term: 'n50', also: ['n₅₀'], knownBy: ['architect'],
      gloss: 'The result of an airtightness test: how many times an hour the air inside would leak out while a fan ' +
        'holds the building 50 pascals above or below the pressure outside. Passivhaus asks for no more than 0.6.'
    },
    {
      term: 'ACH', also: ['air changes per hour', 'air changes an hour'], knownBy: ['architect'],
      gloss: 'Air changes per hour: how many times in an hour the whole volume of air in a building is replaced. ' +
        'In an airtightness result it is the air leaking out at the test’s pressure (see n50); for ventilation it is ' +
        'the fresh air supplied.'
    },
    {
      term: 'air permeability', also: ['q50', 'q₅₀'], knownBy: ['architect', 'developer'],
      gloss: 'The measure of airtightness the UK Building Regulations use: the air leaking out at a test pressure of ' +
        '50 pascals for each square metre of the building’s outer surface, in m³/(h·m²). The lower it is, the better.'
    },
    {
      term: 'blower door', also: ['blower-door', 'airtightness test', 'air leakage test', 'air pressure test'], knownBy: PRO,
      gloss: 'A test of how airtight a building is: a fan fitted in a doorway blows air out (or in), and gauges ' +
        'measure how much leaks through the gaps.'
    },
    {
      term: 'MVHR', also: ['heat recovery ventilation'], knownBy: ['architect', 'developer', 'housing-association'],
      gloss: 'Mechanical ventilation with heat recovery: a quiet fan unit that brings in fresh, filtered air and takes ' +
        'stale air out of kitchens and bathrooms, passing most of the outgoing air’s warmth to the incoming air ' +
        'without mixing them.'
    },
    {
      term: 'summer bypass', also: [], knownBy: [],
      gloss: 'A setting on an MVHR unit that lets incoming air go round the heat exchanger, so that on a warm night ' +
        'it brings in cooler air instead of warming it.'
    },
    {
      term: 'kWh/m²a', knownBy: ['architect'],
      also: ['kWh/m2a', 'kWh/m².a', 'kWh/m2.a', 'kWh/m²/yr', 'kWh/m2/yr', 'kWh/m²/year', 'kWh/m2/year', 'kWh/(m²a)', 'kWh/(m²·a)'],
      gloss: 'Kilowatt-hours per square metre per year: the energy used in a year divided by the floor area, so that ' +
        'buildings of different sizes can be compared. A Passivhaus may need no more than 15 for space heating (or ' +
        'else have a peak heating load of no more than 10 W/m²).'
    },
    {
      term: 'space heating demand', also: ['heating demand'], knownBy: ['architect'],
      gloss: 'The heat a building needs over a whole year to stay warm, divided by its floor area, in kWh/m²a. ' +
        'It is the yearly total, not the peak.'
    },
    {
      term: 'heating load', also: ['peak heating load'], knownBy: ['architect'],
      gloss: 'The most heat a building needs at any one time, on the coldest days, divided by its floor area, in W/m². ' +
        'It sets how big the heating has to be.'
    },
    {
      term: 'PHPP', also: ['Passive House Planning Package', 'Passivhaus Planning Package'], knownBy: [],
      gloss: 'The Passive House Planning Package: the Passivhaus Institut’s spreadsheet for working out a building’s ' +
        'energy balance. It is used to design to the Passivhaus standards and to certify buildings against them.'
    },
    {
      term: 'Passivhaus', also: ['Passive House'], knownBy: PRO,
      gloss: 'A standard, set by the Passivhaus Institut in Germany, for buildings that need very little energy for ' +
        'heating or cooling and stay comfortable all year. It relies on thick insulation, very good windows, ' +
        'airtightness, avoiding thermal bridges, and ventilation with heat recovery.'
    },
    {
      term: 'EnerPHit', also: [], knownBy: [],
      gloss: 'The Passivhaus Institut’s standard for refurbishing existing buildings, where meeting the full ' +
        'Passivhaus standard is rarely practical. Its limits are a little looser.'
    },
    {
      term: 'primary energy', also: [], knownBy: ['architect'],
      gloss: 'The energy taken from the source, such as a gas field or a power station’s fuel, to supply a building: ' +
        'it counts what is lost in making and delivering the energy, not just what the meter shows.'
    },
    {
      term: 'PER', also: ['primary energy renewable'], knownBy: [],
      gloss: 'Primary Energy Renewable: the Passivhaus Institut’s measure of the renewable energy a building needs ' +
        'in a year, counting the losses of storing energy until it is needed. It sets the Classic, Plus and Premium ' +
        'classes.'
    },
    {
      term: 'TFA', also: ['treated floor area'], knownBy: [],
      gloss: 'Treated floor area: the floor area that Passivhaus figures such as kWh/m²a are divided by. It is ' +
        'measured by set rules that leave out, or count only part of, some spaces, so it is usually smaller than ' +
        'the gross floor area.'
    },
    {
      term: 'fRsi', also: ['temperature factor'], knownBy: [],
      gloss: 'The temperature factor: how close the coldest inside surface, such as a window edge or a corner, stays ' +
        'to the room’s temperature rather than the outside’s, from 0 to 1. The higher it is, the lower the risk of ' +
        'condensation and mould.'
    },
    {
      term: 'interstitial condensation', also: [], knownBy: ['architect'],
      gloss: 'Condensation inside a wall, roof or floor, between its layers, where it cannot be seen and can soak ' +
        'insulation or rot timber.'
    },
    {
      term: 'vapour control layer', also: ['VCL', 'vapour barrier', 'vapor barrier', 'vapour check'], knownBy: ['architect', 'developer'],
      gloss: 'A membrane on the warm side of the insulation that limits how much moisture from inside the home gets ' +
        'into the wall or roof, where it could condense.'
    },
    {
      term: 'dew point', also: ['dewpoint'], knownBy: ['architect', 'developer'],
      gloss: 'The temperature at which moisture in the air starts to condense into water on a surface.'
    },
    {
      term: 'hygrothermal', also: ['WUFI'], knownBy: [],
      gloss: 'To do with heat and moisture moving together through walls, roofs and floors. A hygrothermal model, ' +
        'such as WUFI, checks that a build-up will stay dry over the years.'
    },
    {
      term: 'g-value', also: ['g value', 'solar factor'], knownBy: ['architect'],
      gloss: 'The share of the sun’s heat that gets through a window’s glass, from 0 to 1. A higher figure lets in ' +
        'more free warmth in winter, and brings more risk of overheating in summer.'
    },
    {
      term: 'Uw', also: [], knownBy: ['architect'],
      gloss: 'The U-value of a whole window, frame and glass together. Passivhaus asks for no more than 0.85 W/m²K ' +
        'as installed in a cool climate such as the UK’s.'
    },
    {
      term: 'Ug', also: [], knownBy: ['architect'],
      gloss: 'The U-value of a window’s glass alone, at the centre of the pane, away from the frame.'
    },
    {
      term: 'R-value', also: ['thermal resistance'], knownBy: ['architect'],
      gloss: 'How well a layer of material resists heat passing through it, in m²K/W. The higher it is, the better ' +
        'the layer insulates.'
    },
    {
      term: 'thermal conductivity', also: ['λ-value', 'lambda value', 'lambda-value'], knownBy: ['architect'],
      gloss: 'How readily a material lets heat pass through it, in W/mK. The lower it is, the better the material ' +
        'insulates.'
    },
    {
      term: 'embodied carbon', also: [], knownBy: PRO,
      gloss: 'The greenhouse gases released in making, transporting and putting together a building’s materials, and ' +
        'later in repairing, replacing and disposing of them, as opposed to those from running it.'
    },
    {
      term: 'operational carbon', also: [], knownBy: PRO,
      gloss: 'The greenhouse gases released by the energy used to run a building: heating, hot water, lighting and ' +
        'appliances.'
    },
    {
      term: 'whole life carbon', also: ['whole-life carbon'], knownBy: PRO,
      gloss: 'All the greenhouse gases a building is responsible for over its life, from its materials and ' +
        'construction to running it and, in the end, taking it down.'
    },
    {
      term: 'COP', also: ['coefficient of performance'], knownBy: ['architect', 'developer', 'housing-association'],
      gloss: 'Coefficient of performance: how many units of heat a heat pump delivers for each unit of electricity ' +
        'it uses, under one set of conditions. A COP of 3 means three units of heat for one of electricity.'
    },
    {
      term: 'SCOP', also: ['seasonal coefficient of performance'], knownBy: ['architect', 'developer', 'housing-association'],
      gloss: 'Seasonal coefficient of performance: the heat a heat pump delivers for each unit of electricity, ' +
        'averaged over a heating season rather than measured under one set of conditions.'
    },
    {
      term: 'solar gain', also: [], knownBy: PRO,
      gloss: 'Warmth from the sun coming in through the windows. It helps heat a house in winter and can overheat ' +
        'it in summer.'
    },
    {
      term: 'fabric first', also: ['fabric-first'], knownBy: PRO,
      gloss: 'Making the building itself, its insulation, windows and airtightness, do most of the work of keeping ' +
        'it warm, before adding equipment such as heat pumps or solar panels.'
    },
    {
      term: 'thermal envelope', also: ['building envelope', 'building fabric'], knownBy: PRO,
      gloss: 'The building’s outer shell, its walls, roof, floor, windows and doors, which separates the warm inside ' +
        'from the outside.'
    },
    {
      term: 'SAP', also: ['Standard Assessment Procedure'], knownBy: PRO,
      gloss: 'The Standard Assessment Procedure: the UK government’s method for rating a home’s energy performance, ' +
        'used for the Building Regulations and Energy Performance Certificates.'
    },
    {
      term: 'Part L', also: [], knownBy: PRO,
      gloss: 'The part of the Building Regulations in England and Wales that limits how much energy a building may ' +
        'use and how much heat it may lose.'
    }
  ];

  /** How the question names the brief's reader. */
  var READERS = {
    homeowner: 'a homeowner',
    architect: 'an architect',
    developer: 'a developer',
    'housing-association': 'a housing association',
    council: 'a council'
  };

  function quote(words) {
    return '“' + words + '”';
  }

  var folded = Phrase.fold;

  function cleaned(text, max) {
    return String(text).replace(/\s+/g, ' ').trim().slice(0, max).trim();
  }

  /** A list of { term, gloss }: each term once (ignoring case and spacing), cut to length, at most MAX_ENTRIES. */
  function unique(items) {
    var out = [];
    var seen = {};
    items.forEach(function (item) {
      var term = cleaned(item.term, MAX_TERM);
      var key = folded(term);
      if (!/[\p{L}\p{N}]/u.test(term) || seen[key] || out.length >= MAX_ENTRIES) return;
      seen[key] = true;
      out.push({ term: term, gloss: cleaned(item.gloss, MAX_GLOSS) });
    });
    return out;
  }

  /** The glossary in text: one term a line, "term = gloss", the gloss optional. */
  function glossary(text) {
    return unique(String(text || '').split(/\r?\n/).map(function (line) {
      var at = line.indexOf('=');
      return at === -1 ? { term: line, gloss: '' } : { term: line.slice(0, at), gloss: line.slice(at + 1) };
    }));
  }

  function isRecord(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function plain(value) {
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
  }

  /** A stored glossary read back: anything but a list of { term, gloss } reads as none. */
  function stored(value) {
    if (!Array.isArray(value)) return [];
    return unique(value.filter(isRecord).map(function (item) {
      return { term: plain(item.term), gloss: plain(item.gloss) };
    }));
  }

  /** The glossary as lines, for its settings field. */
  function text(list) {
    return stored(list).map(function (e) { return e.gloss ? e.term + ' = ' + e.gloss : e.term; }).join('\n');
  }

  /** list with term and its gloss added at the end, unless it holds the term already. */
  function withTerm(list, term, gloss) {
    return stored(stored(list).concat([{ term: term, gloss: gloss }]));
  }

  /** What the glossary is, to tell when a report made with it is stale. */
  function glossaryKey(list) {
    return JSON.stringify(stored(list));
  }

  /** A spelling as a pattern: a term of four characters or fewer matches only as written, a longer one also as a plural. */
  function pattern(spelling) {
    var exact = spelling.length <= 4;
    return Phrase.wordPattern(spelling, { flags: exact ? 'gu' : 'giu', plural: !exact, joiners: '_-' });
  }

  function compiled(entry) {
    entry.patterns = [entry.term].concat(entry.also).map(pattern);
    return entry;
  }

  /** The starter list with the author's own glossary: their gloss replaces the starter one; their new terms follow. */
  function entries(own) {
    var list = STARTER.map(function (e) {
      return { term: e.term, also: e.also, gloss: e.gloss, knownBy: e.knownBy };
    });
    stored(own).forEach(function (item) {
      var key = folded(item.term);
      var known = list.filter(function (e) {
        return [e.term].concat(e.also).some(function (s) { return folded(s) === key; });
      })[0];
      if (!known) list.push({ term: item.term, also: [], gloss: item.gloss, knownBy: [] });
      else if (item.gloss) known.gloss = item.gloss;
    });
    return list.map(compiled);
  }

  /** The entry a card's words are, { term, gloss }: by any spelling, the author's gloss first. Null if none. */
  function entryFor(words, own) {
    var w = String(words);
    var hit = entries(own).filter(function (e) {
      return e.patterns.some(function (re) {
        re.lastIndex = 0;
        var m = re.exec(w);
        return Boolean(m) && m[0].length === w.length;
      });
    })[0];
    return hit ? { term: hit.term, gloss: hit.gloss } : null;
  }

  /** Words just before or after a term that explain it where it stands. */
  var EXPLAINED_BEFORE = /\(\s*$/;
  var EXPLAINED_AFTER = /^\s*(?:\(|[–—]|-\s)|^\s*,\s*(?:which|that is|i\.e\.|or|meaning)\b|^\s+(?:means|stands for|refers to|describes|measures|is a measure)\b/i;

  function explained(text, m) {
    return EXPLAINED_BEFORE.test(text.slice(0, m.index)) || EXPLAINED_AFTER.test(text.slice(m.index + m.words.length));
  }

  function matchesIn(list, text) {
    var found = [];
    list.forEach(function (entry, n) {
      entry.patterns.forEach(function (re) {
        var m;
        re.lastIndex = 0;
        while ((m = re.exec(text)) !== null) found.push({ entry: n, index: m.index, words: m[0] });
      });
    });
    return found.sort(function (a, b) { return a.index - b.index || b.words.length - a.words.length; });
  }

  /** Where matches overlap, the one that starts first, or else the longer, is kept. */
  function apart(found) {
    var kept = [];
    found.forEach(function (f) {
      var last = kept[kept.length - 1];
      if (!last || f.index >= last.index + last.words.length) kept.push(f);
    });
    return kept;
  }

  function question(words, gloss, reader) {
    var ask = quote(words) + ': will ' + reader + ' know it? ';
    return ask + (gloss ? 'In plain English: ' + gloss : 'Explain it, or say it another way.');
  }

  /**
   * The jargon in paragraphs ({ id, text }, plain text, in the page's order). options: audience,
   * the brief's audience id; glossary, the author's own { term, gloss } list; unquote, a function
   * that blanks quotations out of a paragraph's text. Each, at a term's first use in the draft
   * where the draft doesn't explain it and the reader can't be taken to know it: { kind: 'jargon',
   * blockId, index, words (as written), term, gloss, question }.
   */
  function find(paragraphs, options) {
    var opts = options || {};
    var blank = opts.unquote || function (t) { return t; };
    var reader = READERS[opts.audience] || 'your reader';
    var list = entries(opts.glossary);
    var seen = {};
    var out = [];
    (paragraphs || []).forEach(function (para) {
      var text = blank(String(para.text));
      apart(matchesIn(list, text)).forEach(function (m) {
        var entry = list[m.entry];
        if (seen[m.entry]) return;
        seen[m.entry] = true;
        if (explained(text, m) || entry.knownBy.indexOf(opts.audience) !== -1) return;
        out.push({
          kind: 'jargon', blockId: para.id, index: m.index, words: m.words, term: entry.term, gloss: entry.gloss,
          question: question(m.words, entry.gloss, reader)
        });
      });
    });
    return out;
  }

  /** An entry is known by its term, ignoring case and spacing. */
  function keyOf(entry) {
    return folded(entry.term);
  }

  var WriteOnJargon = {
    keyOf: keyOf,
    STARTER: STARTER,
    MAX_TERM: MAX_TERM,
    MAX_GLOSS: MAX_GLOSS,
    MAX_ENTRIES: MAX_ENTRIES,
    find: find,
    glossary: glossary,
    stored: stored,
    text: text,
    withTerm: withTerm,
    glossaryKey: glossaryKey,
    entryFor: entryFor
  };

  root.WriteOnJargon = WriteOnJargon;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = WriteOnJargon;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
