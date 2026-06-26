var SHEET_ID = 'REPLACE_WITH_SHEET_ID';
var SHEET_NAME = 'Sheet1';
var TEACHER_EMAIL = 'teacher@school.edu';

// Bounded tag vocabulary — edit to match your courses/content types.
// Run normalizeTagsNightly() on a time-driven trigger to keep sheet data clean.
var ALLOWED_TAGS = [
  'math', 'science', 'history', 'english', 'art', 'music', 'cybsersecurity',
  'technology', 'news', 'video', 'article', 'tool', 'fun', 'reading', 
  'Python', 'web_servers', 'AI', 'web_frameworks'
];

// Domain → suggested tags. Checked at POST time; teacher can override in share UI.
var DOMAIN_TAG_MAP = {
  'khanacademy.org':        ['math', 'tool'],
  'desmos.com':             ['math', 'tool'],
  'geogebra.org':           ['math', 'tool'],
  'youtube.com':            ['video'],
  'youtu.be':               ['video'],
  'ted.com':                ['video'],
  'nasa.gov':               ['science'],
  'nationalgeographic.com': ['science'],
  'phet.colorado.edu':      ['science', 'tool'],
  'pbs.org':                ['article'],
  'nytimes.com':            ['news', 'article'],
  'wikipedia.org':          ['article'],
  'newsela.com':            ['reading', 'news'],
  'readworks.org':          ['reading'],
  'commonlit.org':          ['reading', 'english'],
  'code.org':               ['technology', 'tool'],
  'scratch.mit.edu':        ['technology', 'tool'],
  'quizlet.com':            ['tool']
};

// Redirect-tracker domains to unwrap server-side.
var TRACKER_DOMAINS = [
  'news.google.com', 'google.com/url', 'bit.ly', 't.co', 'tinyurl.com', 'ow.ly', 'buff.ly'
];

function _getSheet() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  return ss.getSheetByName(SHEET_NAME);
}

// Follow redirect chain up to 5 hops for known tracker/aggregator URLs.
function _resolveUrl(url) {
  if (!url) return url;
  var isTracker = TRACKER_DOMAINS.some(function(d) { return url.indexOf(d) !== -1; });
  if (!isTracker) return url;
  try {
    var current = url;
    for (var i = 0; i < 5; i++) {
      var resp = UrlFetchApp.fetch(current, { followRedirects: false, muteHttpExceptions: true });
      var code = resp.getResponseCode();
      if (code >= 300 && code < 400) {
        var loc = resp.getHeaders()['Location'];
        if (!loc) break;
        current = loc;
      } else {
        break;
      }
    }
    return current;
  } catch (e) {
    return url;
  }
}

// Strip tags not in ALLOWED_TAGS; deduplicate; preserve canonical casing from ALLOWED_TAGS.
// Case-insensitive input so '#Python', 'python', 'PYTHON' all resolve to the canonical form.
function _normalizeTags(tagStr) {
  if (!tagStr) return '';
  var lowerAllowed = ALLOWED_TAGS.map(function(t) { return t.toLowerCase(); });
  var seen = [];
  var out = [];
  tagStr.split(',').forEach(function(t) {
    var lower = t.trim().toLowerCase();
    if (!lower) return;
    var idx = lowerAllowed.indexOf(lower);
    if (idx !== -1 && seen.indexOf(lower) === -1) {
      seen.push(lower);
      out.push(ALLOWED_TAGS[idx]); // return canonical form (e.g. 'Python', 'AI')
    }
  });
  return out.join(',');
}

// Pull hashtags from text and normalize against allowed vocab.
function _extractTags(text) {
  var m = text.match(/#(\w[\w-]*)/g);
  if (!m) return '';
  var raw = m.map(function(t) { return t.replace('#', '').toLowerCase(); });
  return _normalizeTags(raw.join(','));
}

// Time-driven trigger: normalize all existing tag data against current ALLOWED_TAGS.
// Set up in Apps Script → Triggers → normalizeTagsNightly → Time-driven → Day timer.
function normalizeTagsNightly() {
  var sheet = _getSheet();
  var data = sheet.getDataRange().getValues();
  var headers = data[0];
  var tagsIdx = headers.indexOf('tags');
  if (tagsIdx === -1) return;
  for (var i = 1; i < data.length; i++) {
    var raw = String(data[i][tagsIdx] || '');
    var normalized = _normalizeTags(raw);
    if (normalized !== raw) {
      sheet.getRange(i + 1, tagsIdx + 1).setValue(normalized);
    }
  }
}

function doGet(e) {
  var params = e.parameter || {};

  // Returns allowed tags + domain map — no auth required (config only, not sensitive).
  if (params.getTags === '1') {
    return ContentService
      .createTextOutput(JSON.stringify({ allowedTags: ALLOWED_TAGS, domainMap: DOMAIN_TAG_MAP }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  if (params.whoami === '1') {
    var caller = Session.getActiveUser().getEmail() || null;
    return ContentService
      .createTextOutput(JSON.stringify({ email: caller, isTeacher: caller === TEACHER_EMAIL }))
      .setMimeType(ContentService.MimeType.JSON);
  }

  var sheet = _getSheet();
  var values = sheet.getDataRange().getValues();
  var headers = values.shift();
  var rows = values.map(function(r, i) {
    var obj = {};
    headers.forEach(function(h, idx) { obj[h] = r[idx]; });
    obj._row = i + 2;
    return obj;
  });

  if (params.id) {
    var found = rows.filter(function(r) { return r.id === params.id; });
    return ContentService.createTextOutput(JSON.stringify(found[0] || null)).setMimeType(ContentService.MimeType.JSON);
  }
  if (params.tag) {
    var tag = params.tag.toLowerCase();
    rows = rows.filter(function(r) {
      return (r.tags || '').toLowerCase().split(',').map(function(t) { return t.trim(); }).indexOf(tag) !== -1;
    });
  }
  if (params.status) {
    rows = rows.filter(function(r) { return (r.status || '') === params.status; });
  }
  var limit = params.limit ? parseInt(params.limit, 10) : 100;
  return ContentService.createTextOutput(JSON.stringify(rows.slice(0, limit))).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var params = e.parameter || {};
  var action = params.action || 'create';
  var wantsHtml = params.htmlResponse === '1';

  var sender = Session.getActiveUser().getEmail() || 'unknown';
  if (sender !== TEACHER_EMAIL) {
    if (wantsHtml) {
      return HtmlService.createHtmlOutput(
        '<p style="font-family:Arial;padding:20px">Not authorized to post.</p>' +
        '<p><a href="javascript:history.back()">Go back</a></p>'
      );
    }
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Forbidden' })).setMimeType(ContentService.MimeType.JSON);
  }

  if (action === 'create') return _createItem(params, e.postData && e.postData.contents, wantsHtml);
  if (action === 'update') return _updateItem(params);
  if (action === 'delete') return _deleteItem(params);
  return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unknown action' })).setMimeType(ContentService.MimeType.JSON);
}

function _createItem(params, raw, wantsHtml) {
  var sheet = _getSheet();
  var id = Utilities.getUuid();
  var ts = new Date().toISOString();
  var title = params.title || '';
  var text = params.text || '';
  var url = _resolveUrl(params.url || '');
  var thread = params.thread || '';
  var tags = _normalizeTags(params.tags || _extractTags(text));
  var sender = Session.getActiveUser().getEmail() || '';
  var status = 'published';

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var row = [];
  headers.forEach(function(h) {
    switch (h) {
      case 'id':          row.push(id); break;
      case 'timestamp':   row.push(ts); break;
      case 'title':       row.push(title); break;
      case 'text':        row.push(text); break;
      case 'url':         row.push(url); break;
      case 'tags':        row.push(tags); break;
      case 'thread':      row.push(thread); break;
      case 'senderEmail': row.push(sender); break;
      case 'status':      row.push(status); break;
      case 'rawPayload':  row.push(raw || ''); break;
      default:            row.push(''); break;
    }
  });
  sheet.appendRow(row);

  if (wantsHtml) {
    return HtmlService.createHtmlOutput(
      '<!DOCTYPE html><html><head>' +
      '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<style>body{font-family:Arial,sans-serif;text-align:center;padding:40px;color:#333}' +
      '.check{font-size:48px;color:#2C7E34}a{color:#2C7E34;font-size:16px}</style>' +
      '<script>setTimeout(function(){history.back();},2000);<\/script>' +
      '</head><body>' +
      '<p class="check">&#10003;</p><p>Posted to RecList!</p>' +
      '<p><a href="javascript:history.back()">Go back</a></p>' +
      '</body></html>'
    );
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: true, id: id })).setMimeType(ContentService.MimeType.JSON);
}

function _updateItem(params) {
  var sheet = _getSheet();
  var rows = sheet.getDataRange().getValues();
  var headers = rows.shift();
  var id = params.id;
  for (var i = 0; i < rows.length; i++) {
    if (rows[i][headers.indexOf('id')] === id) {
      ['title', 'text', 'url', 'tags', 'thread', 'status'].forEach(function(k) {
        if (params[k] !== undefined) {
          sheet.getRange(i + 2, headers.indexOf(k) + 1).setValue(params[k]);
        }
      });
      return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Not found' })).setMimeType(ContentService.MimeType.JSON);
}

function _deleteItem(params) {
  if (!params.id) return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Missing id' })).setMimeType(ContentService.MimeType.JSON);
  params.status = 'deleted';
  return _updateItem(params);
}
