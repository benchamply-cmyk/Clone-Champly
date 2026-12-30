-- Souvenirs importés puis effacés par Ben : on ne garde qu'une empreinte, pas le texte, pour que l'import ne les ramène pas.
CREATE TABLE effaces (
  empreinte text PRIMARY KEY,
  le timestamptz NOT NULL DEFAULT now()
);
