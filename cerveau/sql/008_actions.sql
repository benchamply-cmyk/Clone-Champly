-- De quoi annuler les dernières actions. `avant` contient du texte de Ben : tout est effacé au bout d'un jour.
CREATE TABLE actions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  groupe uuid NOT NULL,               -- une demande de Ben, même si elle touche plusieurs lignes
  client text NOT NULL,
  libelle text NOT NULL,
  nom_table text,                     -- NULL : action définitive
  cible uuid,
  avant jsonb,                        -- NULL : la ligne n'existait pas
  apres text,                         -- empreinte de la ligne après l'action ; NULL : supprimée
  le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX actions_client ON actions (client, id);
