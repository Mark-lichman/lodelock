-- The hourly rate limit counts one sender's accepted intake rows in the last hour.
-- intake_sender has no state, so the count read every row the sender logged that hour, accepted or not.
CREATE INDEX intake_sender_state ON intake(sender, state, received_at);
