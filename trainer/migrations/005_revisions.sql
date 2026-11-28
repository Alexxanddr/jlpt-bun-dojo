CREATE TABLE revisions (
 exercise_id TEXT PRIMARY KEY REFERENCES attempts(exercise_id), result TEXT NOT NULL
);
