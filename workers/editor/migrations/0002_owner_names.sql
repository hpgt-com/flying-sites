-- Navnet til eierne (som står i EDITOR_OWNERS), slik det vises i pull requestene og som «gjennomgått av». Eieren setter
-- det selv under «Personer». Uten navn kan eieren ikke sette «gjennomgått», så e-postadressen aldri havner i repoet.
CREATE TABLE owner_names (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL
);
