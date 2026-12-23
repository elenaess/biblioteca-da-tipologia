-- This preview records only rate-limit counters, never card data or Stripe client secrets.
CREATE TABLE IF NOT EXISTS migration_payment_test_usage (
  day TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  request_count INTEGER NOT NULL CHECK(request_count BETWEEN 1 AND 20),
  PRIMARY KEY(day,user_id)
);
