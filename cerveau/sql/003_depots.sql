-- Dépôts GitHub suivis par un projet. `etat` est une copie jetable : tout peut être relu.
CREATE TABLE depots (
  nom text PRIMARY KEY,               -- « proprietaire/depot »
  projet_id uuid NOT NULL REFERENCES projets(id) ON DELETE CASCADE,
  etat jsonb,
  erreur text,
  lu_le timestamptz
);
CREATE UNIQUE INDEX depots_nom ON depots (lower(nom));
CREATE INDEX depots_projet ON depots (projet_id);
