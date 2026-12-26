-- Private diagnostics DB only. Do not put rows in wiki/source publication.
-- No Discord user/guild/channel id, username, interaction token or scope hash.
CREATE TABLE IF NOT EXISTS companion_question_log (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL UNIQUE CHECK(length(event_id)=64),
  chain_id TEXT NOT NULL CHECK(length(chain_id)=64),
  created_ms INTEGER NOT NULL,
  campaign TEXT NOT NULL CHECK(campaign IN ('Waterdeep','Candlekeep')),
  revision TEXT,
  command TEXT NOT NULL CHECK(command IN ('ask','who','quest','recap','relationships','search','status','view')),
  question TEXT NOT NULL CHECK(length(question)<=900),
  operation TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK(outcome IN ('answered','clarification','unanswered','evidence-only','search-results','ai-assisted','restricted','invalid','declined','control','runtime-error','delivery-failed')),
  answer_kind TEXT NOT NULL,
  resolution_method TEXT NOT NULL,
  preview TEXT NOT NULL CHECK(length(preview)<=1000),
  refs TEXT NOT NULL CHECK(json_valid(refs)),
  cards INTEGER NOT NULL DEFAULT 0,
  images INTEGER NOT NULL DEFAULT 0,
  response_ms INTEGER NOT NULL,
  delivery TEXT NOT NULL CHECK(delivery IN ('delivered','failed')),
  is_followup INTEGER NOT NULL CHECK(is_followup IN (0,1)),
  redacted INTEGER NOT NULL CHECK(redacted IN (0,1))
);
CREATE INDEX IF NOT EXISTS companion_question_log_created ON companion_question_log(created_ms);
CREATE INDEX IF NOT EXISTS companion_question_log_chain ON companion_question_log(chain_id,created_ms,seq);
CREATE INDEX IF NOT EXISTS companion_question_log_outcome ON companion_question_log(outcome,created_ms);
-- A clarification chain is a single learning opportunity, not multiple failures.
-- Recent prompts remain pending for 10 min. Unanswered/evidence-only/expired
-- clarifications and runtime/delivery failures are distinct review categories.
CREATE VIEW IF NOT EXISTS companion_question_review AS
WITH ranked AS (
 SELECT *, row_number() OVER(PARTITION BY chain_id ORDER BY created_ms,seq) AS first_rank,
 row_number() OVER(PARTITION BY chain_id ORDER BY created_ms DESC,seq DESC) AS last_rank,
 count(*) OVER(PARTITION BY chain_id) AS turns
 FROM companion_question_log
)
SELECT last.chain_id, first.created_ms AS first_ms, last.created_ms AS last_ms,
 first.campaign, first.question AS original_question, first.command,
 last.operation, last.outcome AS final_outcome, last.resolution_method, last.preview AS final_preview,
 last.refs, last.turns, last.delivery,
 CASE
  WHEN last.outcome='clarification' AND last.created_ms>=(unixepoch()*1000-600000) THEN 'pending'
  WHEN last.outcome='clarification' THEN 'unresolved-clarification'
  WHEN last.outcome='declined' THEN 'declined-clarification'
  WHEN last.outcome='answered' AND last.turns>1 THEN 'resolved-after-clarification'
  ELSE last.outcome
 END AS review_status
FROM ranked last JOIN ranked first ON first.chain_id=last.chain_id AND first.first_rank=1
WHERE last.last_rank=1;
