CREATE TABLE visitors (
    ip_hash BLOB PRIMARY KEY CHECK (length(ip_hash) = 16),
    last_day INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE totals (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    visitors INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0
) STRICT;

INSERT INTO totals (id) VALUES (1);

CREATE TABLE recent_days (
    slot INTEGER PRIMARY KEY CHECK (slot BETWEEN 0 AND 6),
    day INTEGER NOT NULL,
    views INTEGER NOT NULL
) STRICT;

-- Use the database clock so requests delayed across midnight cannot backdate a visit.
CREATE VIEW stats_day AS
SELECT (unixepoch() + 28800) / 86400 AS day;

CREATE TRIGGER count_new_visitor AFTER INSERT ON visitors
BEGIN
    UPDATE totals SET visitors = visitors + 1 WHERE id = 1;
END;

CREATE TRIGGER count_new_visit AFTER UPDATE OF last_day ON visitors
WHEN NEW.last_day > OLD.last_day
BEGIN
    UPDATE totals SET views = views + 1 WHERE id = 1;

    INSERT INTO recent_days (slot, day, views)
    VALUES (NEW.last_day % 7, NEW.last_day, 1)
    ON CONFLICT (slot) DO UPDATE SET
        day = excluded.day,
        views = CASE
            WHEN recent_days.day = excluded.day THEN recent_days.views + 1
            ELSE 1
        END;
END;
