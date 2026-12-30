-- A dedicated private D1 database (binding FEEDBACK_DB).
-- Pending snapshots expire after ten minutes and carry a short-lived hashed
-- scope; the explicit review queue carries no player/guild/channel identity.
CREATE TABLE IF NOT EXISTS companion_feedback_pending (
  nonce TEXT PRIMARY KEY CHECK(length(nonce)=32),
  scope TEXT NOT NULL CHECK(length(scope)=64),
  delivery_key TEXT NOT NULL UNIQUE CHECK(length(delivery_key)=64),
  created_ms INTEGER NOT NULL,
  expires_ms INTEGER NOT NULL CHECK(expires_ms>created_ms),
  campaign TEXT NOT NULL CHECK(campaign IN ('Waterdeep','Candlekeep')),
  revision TEXT NOT NULL CHECK(length(revision)=64),
  command TEXT NOT NULL,
  question TEXT NOT NULL,
  answer_kind TEXT NOT NULL,
  preview TEXT NOT NULL,
  refs TEXT NOT NULL CHECK(json_valid(refs))
);
CREATE INDEX IF NOT EXISTS companion_feedback_pending_expiry ON companion_feedback_pending(expires_ms);
CREATE TABLE IF NOT EXISTS companion_feedback_review (
  nonce TEXT PRIMARY KEY CHECK(length(nonce)=32),
  created_ms INTEGER NOT NULL,
  rated_ms INTEGER NOT NULL,
  campaign TEXT NOT NULL CHECK(campaign IN ('Waterdeep','Candlekeep')),
  revision TEXT NOT NULL CHECK(length(revision)=64),
  command TEXT NOT NULL,
  question TEXT NOT NULL,
  answer_kind TEXT NOT NULL,
  preview TEXT NOT NULL,
  refs TEXT NOT NULL CHECK(json_valid(refs)),
  rating TEXT NOT NULL CHECK(rating IN ('helpful','flag')),
  reason TEXT CHECK(reason IS NULL OR (rating='flag' AND reason IN ('incorrect','incomplete','wrong-entity','formatting','could-not-answer','other')))
);
CREATE INDEX IF NOT EXISTS companion_feedback_review_rating_date ON companion_feedback_review(rating,rated_ms);
CREATE INDEX IF NOT EXISTS companion_feedback_review_expiry ON companion_feedback_review(rated_ms);
-- Owner/admin-only SQL review view; not published to the wiki or Discord.
CREATE VIEW IF NOT EXISTS companion_flagged_feedback AS SELECT
 rated_ms,campaign,revision,command,question,answer_kind,preview,refs,reason
 FROM companion_feedback_review WHERE rating='flag';
CREATE TABLE IF NOT EXISTS companion_feedback_question_link (
 nonce TEXT PRIMARY KEY CHECK(length(nonce)=32),
 event_id TEXT NOT NULL CHECK(length(event_id)=64),
 rated_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS companion_feedback_link_expiry ON companion_feedback_question_link(rated_ms);
