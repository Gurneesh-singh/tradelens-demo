CREATE TABLE IF NOT EXISTS journal_sessions (
  id TEXT PRIMARY KEY NOT NULL,
  position_id TEXT NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK (stage IN ('entry', 'exit')),
  status TEXT NOT NULL CHECK (status IN ('draft', 'confirmed')),
  question_version TEXT NOT NULL,
  current_step INTEGER NOT NULL DEFAULT 0 CHECK (current_step >= 0 AND current_step <= 5),
  created_at_utc TEXT NOT NULL,
  updated_at_utc TEXT NOT NULL,
  confirmed_at_utc TEXT,
  UNIQUE (position_id, stage),
  CHECK (
    (status = 'draft' AND confirmed_at_utc IS NULL)
    OR (status = 'confirmed' AND confirmed_at_utc IS NOT NULL)
  )
);

CREATE INDEX IF NOT EXISTS journal_sessions_position_idx
  ON journal_sessions(position_id, stage);

CREATE INDEX IF NOT EXISTS journal_sessions_status_idx
  ON journal_sessions(status, updated_at_utc);

CREATE TABLE IF NOT EXISTS journal_answers (
  session_id TEXT NOT NULL REFERENCES journal_sessions(id) ON DELETE CASCADE,
  question_key TEXT NOT NULL CHECK (question_key IN (
    'entry_reason_trigger',
    'time_horizon',
    'expected_scenario',
    'invalidation_action',
    'market_context',
    'outcome',
    'plan_adherence',
    'changes_response',
    'lesson_next_action'
  )),
  response_status TEXT NOT NULL CHECK (response_status IN ('answered', 'skipped')),
  answer_text TEXT,
  updated_at_utc TEXT NOT NULL,
  PRIMARY KEY (session_id, question_key),
  CHECK (
    (response_status = 'answered' AND answer_text IS NOT NULL AND length(trim(answer_text)) > 0)
    OR (response_status = 'skipped' AND (answer_text IS NULL OR length(trim(answer_text)) = 0))
  )
);

CREATE INDEX IF NOT EXISTS journal_answers_session_idx
  ON journal_answers(session_id);
