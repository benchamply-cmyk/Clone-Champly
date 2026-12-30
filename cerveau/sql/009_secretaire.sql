-- Les chats lus en entier sont des fichiers du dossier de Ben ; une version plus récente d'un document remplace l'ancienne, sans l'effacer.
ALTER TABLE documents DROP CONSTRAINT documents_genre_check;
ALTER TABLE documents ADD CONSTRAINT documents_genre_check CHECK (genre IN ('compétence','connaissance','document','chat'));
ALTER TABLE documents ADD COLUMN remplace_par text;
