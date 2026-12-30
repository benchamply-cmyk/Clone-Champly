CREATE EXTENSION IF NOT EXISTS vector;

-- Un client = une porte d'entrée (Claude, téléphone, navigateur…), avec sa propre clé révocable.
CREATE TABLE clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL UNIQUE,
  cle_hash text NOT NULL UNIQUE,
  droits text[] NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  vu_le timestamptz,
  revoque_le timestamptz
);

CREATE TABLE projets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom text NOT NULL,
  but text NOT NULL DEFAULT '',
  statut text NOT NULL DEFAULT 'en cours' CHECK (statut IN ('idée','en cours','en pause','terminé')),
  prochain_pas text NOT NULL DEFAULT '',
  maj_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX projets_nom ON projets (lower(nom));

CREATE TABLE memoires (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('fait','préférence','décision','note','source','procédure','conversation')),
  titre text NOT NULL DEFAULT '',
  contenu text NOT NULL,
  projet_id uuid REFERENCES projets(id),
  tags text[] NOT NULL DEFAULT '{}',
  origine text NOT NULL,              -- nom du client qui a écrit
  source_url text,
  statut text NOT NULL DEFAULT 'active' CHECK (statut IN ('active','oubliée')),
  utilite int NOT NULL DEFAULT 0,     -- retours de Ben : pèse sur le classement
  empreinte text NOT NULL,            -- détection des doublons exacts
  vecteur vector(384),                -- NULL tant que le modèle local n'a pas tourné
  recherche tsvector GENERATED ALWAYS AS (to_tsvector('french', titre || ' ' || contenu)) STORED,
  cree_le timestamptz NOT NULL DEFAULT now(),
  maj_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX memoires_empreinte ON memoires (empreinte) WHERE statut = 'active';
CREATE INDEX memoires_recherche ON memoires USING gin (recherche);
CREATE INDEX memoires_vecteur ON memoires USING hnsw (vecteur vector_cosine_ops);

-- Historique : rien n'est écrasé sans trace.
CREATE TABLE historique (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  memoire_id uuid NOT NULL REFERENCES memoires(id) ON DELETE CASCADE,
  action text NOT NULL,
  avant jsonb,
  client text NOT NULL,
  le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX historique_memoire ON historique (memoire_id, id);

CREATE TABLE taches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titre text NOT NULL,
  projet_id uuid REFERENCES projets(id),
  echeance date,
  priorite text NOT NULL DEFAULT 'moyenne' CHECK (priorite IN ('haute','moyenne','basse')),
  statut text NOT NULL DEFAULT 'à faire' CHECK (statut IN ('à faire','en cours','terminée','abandonnée')),
  reports int NOT NULL DEFAULT 0,     -- combien de fois l'échéance a été repoussée
  origine text NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now(),
  maj_le timestamptz NOT NULL DEFAULT now()
);

-- Un client peut proposer un oubli ; seul un accès admin (Ben) le valide.
CREATE TABLE propositions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  memoire_id uuid NOT NULL REFERENCES memoires(id) ON DELETE CASCADE,
  raison text NOT NULL,
  client text NOT NULL,
  statut text NOT NULL DEFAULT 'en attente' CHECK (statut IN ('en attente','approuvée','refusée')),
  cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX propositions_ouvertes ON propositions (memoire_id) WHERE statut = 'en attente';
