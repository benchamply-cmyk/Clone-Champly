-- Le référentiel : une image, reconstruite à volonté, des fichiers sources. L'original reste toujours le fichier.
CREATE TABLE documents (
  chemin text PRIMARY KEY,            -- « fourni/… » (livré avec BenLeClone) ou « documents/… » (dossier de Ben)
  signature text NOT NULL,            -- change quand le fichier change
  genre text NOT NULL CHECK (genre IN ('compétence','connaissance','document')),
  titre text NOT NULL,
  resume text NOT NULL DEFAULT '',
  contenu text NOT NULL DEFAULT '',
  erreur text,
  lu_le timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE passages (
  chemin text NOT NULL REFERENCES documents(chemin) ON DELETE CASCADE,
  rang int NOT NULL,
  titre text NOT NULL,
  contenu text NOT NULL,
  vecteur vector(384),
  recherche tsvector GENERATED ALWAYS AS (setweight(to_tsvector('french', titre), 'A') || setweight(to_tsvector('french', contenu), 'B')) STORED,
  PRIMARY KEY (chemin, rang)
);
CREATE INDEX passages_recherche ON passages USING gin (recherche);
