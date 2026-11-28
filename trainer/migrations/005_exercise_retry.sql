ALTER TABLE exercises ADD COLUMN retry_of TEXT REFERENCES exercises(id);
