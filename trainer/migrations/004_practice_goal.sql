ALTER TABLE exercises ADD COLUMN goal TEXT;

INSERT INTO grammar (id, category, title_it, title_en, description_it, description_en, pattern) VALUES
    ('particle-practice', 'particles', 'Particelle nella stessa frase', 'Particles in one sentence',
     'Usa le particelle per collegare gli elementi della frase.', 'Use particles to connect the parts of the sentence.',
     'N + particle'),
    ('demonstrative-practice', 'basics', 'Sistema こ・そ・あ・ど', 'こ・そ・あ・ど demonstratives',
     'Scegli la forma dimostrativa in base a distanza o domanda.', 'Choose the demonstrative for distance or a question.',
     'こ・そ・あ・ど');
