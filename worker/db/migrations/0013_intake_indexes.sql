-- Indexes for the scout intake, so each check reads a few rows, not a whole table.
-- Without them one scout run read about 10 million rows and used up D1's free daily reads.

-- The daily cap counts today's accepted intake rows.
CREATE INDEX intake_state ON intake(state, received_at);

-- A known board matches without regard to case.
CREATE INDEX boards_lower ON boards(ats, lower(board));
