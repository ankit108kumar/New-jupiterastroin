CREATE TABLE IF NOT EXISTS collection_entries (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 slug TEXT NOT NULL UNIQUE,
 title TEXT NOT NULL,
 collection_type TEXT NOT NULL DEFAULT 'wisdom',
 summary TEXT NOT NULL DEFAULT '',
 body TEXT NOT NULL,
 structured_data TEXT NOT NULL DEFAULT '{}',
 author TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','published','rejected')),
 created_by_email TEXT NOT NULL,
 created_at TEXT NOT NULL,
 updated_at TEXT NOT NULL,
 published_at TEXT,
 featured_image_url TEXT NOT NULL DEFAULT '',
 featured_image_position TEXT NOT NULL DEFAULT '{"x":50,"y":50,"zoom":1}',
 image_alt TEXT NOT NULL DEFAULT '',
 seo_title TEXT NOT NULL DEFAULT '',
 seo_description TEXT NOT NULL DEFAULT '',
 seo_keywords TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS collection_seed_state (
 seed_key TEXT PRIMARY KEY,
 seeded_at TEXT NOT NULL
);
