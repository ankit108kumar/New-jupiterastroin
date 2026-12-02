CREATE TABLE IF NOT EXISTS visitor_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 visitor_id TEXT NOT NULL,
 ip_address TEXT NOT NULL DEFAULT '',
 country TEXT NOT NULL DEFAULT '',
 region TEXT NOT NULL DEFAULT '',
 city TEXT NOT NULL DEFAULT '',
 postal_code TEXT NOT NULL DEFAULT '',
 latitude TEXT NOT NULL DEFAULT '',
 longitude TEXT NOT NULL DEFAULT '',
 timezone TEXT NOT NULL DEFAULT '',
 asn INTEGER,
 colo TEXT NOT NULL DEFAULT '',
 page_path TEXT NOT NULL DEFAULT '',
 referrer TEXT NOT NULL DEFAULT '',
 user_agent TEXT NOT NULL DEFAULT '',
 browser TEXT NOT NULL DEFAULT '',
 operating_system TEXT NOT NULL DEFAULT '',
 device TEXT NOT NULL DEFAULT '',
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_visitor_events_created ON visitor_events(created_at);
CREATE INDEX IF NOT EXISTS idx_visitor_events_visitor ON visitor_events(visitor_id);
CREATE INDEX IF NOT EXISTS idx_visitor_events_country ON visitor_events(country);
CREATE INDEX IF NOT EXISTS idx_visitor_events_ip ON visitor_events(ip_address);