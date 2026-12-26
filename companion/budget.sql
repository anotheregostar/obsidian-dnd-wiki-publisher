-- Optional persistent free-only reservation counter; deploy only when AI enabled.
CREATE TABLE IF NOT EXISTS companion_budget (
  day TEXT PRIMARY KEY,
  neuron_reservations INTEGER NOT NULL CHECK (neuron_reservations >= 0),
  users TEXT NOT NULL CHECK (json_valid(users))
);
