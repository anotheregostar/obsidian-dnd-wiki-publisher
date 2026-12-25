'use strict';
// Source-neutral structural rules. No source_basis, review_status or transcript
// eligibility checks. Keep scope, privacy, identity and chronology independent.
const lower = value => String(value ?? '').trim().toLowerCase();
const isRecord = value => value !== null && Object.prototype.toString.call(value) === '[object Object]';
const isHidden = value => ['private','dm','dm_only','dm-only'].includes(lower(value?.visibility)) ||
  value?.private === true || value?.dm_only === true || lower(value?.draft) === 'true' || lower(value?.mycontainer?.draft) === 'true';
const isPublicRecord = value => isRecord(value) && !isHidden(value);
const scope = value => lower(value?.record_scope);
const isUndatedScope = value => ['undated_legacy_snapshot','legacy_cumulative_baseline','current_status_snapshot'].includes(scope(value));
const isSessionScope = (value, {allowSnapshot=false}={}) => ['', 'session_event'].includes(scope(value)) ||
  (allowSnapshot && scope(value) === 'current_status_snapshot');
const isDatedCandidate = value => isPublicRecord(value) && !isUndatedScope(value);
const hasStableId = value => typeof value?.id === 'string' && !!value.id.trim();
function isISODate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value+'T00:00:00Z');
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0,10) === value;
}
// Compatibility: date-prefix fields and JS Date objects are normalized only
// at consumers that historically accepted them. Exact date fields stay exact.
function datePrefix(value) {
  const raw = Object.prototype.toString.call(value) === '[object Date]'
    ? (Number.isNaN(value.valueOf()) ? '' : value.toISOString().slice(0,10))
    : typeof value === 'string' ? value.trim().slice(0,10) : '';
  return isISODate(raw) ? raw : '';
}
function matchesRecordDate(value,date,{prefix=false}={}) {
  if (!isISODate(date)) return false;
  if (!value?.session_date) return true;
  return (prefix ? datePrefix(value.session_date) : value.session_date) === date;
}
function isSessionRecord(value,date,options={}) {
  return isPublicRecord(value) && isSessionScope(value,options) && matchesRecordDate(value,date,options);
}
module.exports = Object.freeze({isRecord,isHidden,isPublicRecord,scope,isUndatedScope,isSessionScope,isDatedCandidate,hasStableId,isISODate,datePrefix,matchesRecordDate,isSessionRecord});

