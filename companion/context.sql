-- Only short-lived bot invocation context, no message history or raw user text.
-- Hashed guild+channel+user+campaign scope and matching public release revision.
CREATE TABLE IF NOT EXISTS companion_context (
  scope TEXT PRIMARY KEY,
  revision TEXT NOT NULL,
  state TEXT NOT NULL CHECK(json_valid(state)),
  expires INTEGER NOT NULL,
  updated TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS companion_context_expiry ON companion_context(expires);
