'use strict';

// A printed list number is presentation, not part of a prompt. Limit the
// match to one line and keep decimals, dotted dates and numeric lists intact.
const ordinal=/^[0-9０-９]+[ \t　]*(?:[.．](?![0-9０-９])|[)）]|、)[ \t　]*(?=\S)/u;
const sequence=/^[0-9０-９]+[ \t　]*、[ \t　]*[0-9０-９]+[ \t　]*(?:、|和|与|及|或)/u;
const years=/^[0-9０-９]{4}[ \t　]*、[ \t　]*[0-9０-９]{4}[ \t　]*年/u;
function stripNumber(text){
  const line=text.trim();
  return sequence.test(line)||years.test(line)?line:line.replace(ordinal,'');
}

// Keep the exact v0.3.0 auto-id input. Fixing display and comparison must
// not reassign attempts or invalidate a note's hand-authored block id.
function legacyIdText(text){
  return text.replace(/^\d+\s*[.．、)）]\s*/, '').trim();
}

module.exports={stripNumber,legacyIdText};
