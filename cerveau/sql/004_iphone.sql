-- Un iPhone est un client comme un autre (listé, révocable), avec une clé de chiffrement partagée en plus.
ALTER TABLE clients ADD COLUMN cle_synchro text;
-- Actions reçues des téléphones : une action renvoyée après une coupure n'est jamais appliquée deux fois.
CREATE TABLE operations (
  id uuid PRIMARY KEY,
  client text NOT NULL,
  erreur text,
  le timestamptz NOT NULL DEFAULT now()
);
