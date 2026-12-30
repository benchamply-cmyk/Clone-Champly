-- Tâches qui reviennent. `regle` : « jour », « ouvre », « sem:1 » (lundi) ou « mois:5 ».
CREATE TABLE routines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  titre text NOT NULL,
  projet_id uuid REFERENCES projets(id),
  regle text NOT NULL,
  derniere date NOT NULL,             -- dernière échéance déjà traitée
  tache_id uuid,
  cree_le timestamptz NOT NULL DEFAULT now()
);
-- Tâches créées par une règle. La clé désigne la situation : elle n'est signalée qu'une fois tant qu'elle dure.
CREATE TABLE automatismes (
  cle text PRIMARY KEY,
  tache_id uuid NOT NULL,
  le timestamptz NOT NULL DEFAULT now()
);
-- Écarts que Ben a jugés normaux. Une empreinte, pas le texte ; un texte modifié redevient à vérifier.
CREATE TABLE ecarts_ignores (
  cle text PRIMARY KEY,
  le timestamptz NOT NULL DEFAULT now()
);
