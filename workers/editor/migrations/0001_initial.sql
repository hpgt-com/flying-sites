-- Redigeringsappen (workers/editor, beslutning 0009). Eierne står i hemmeligheten EDITOR_OWNERS på Workeren, ikke her,
-- så ingen kan låse alle ute og en gjenoppretting aldri gir noen tilgang tilbake.

-- Redaktørene og godkjennerne eierne har lagt til. regions: kommaseparerte regioner personen kan endre, tom for alle.
CREATE TABLE people (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL CHECK (role IN ('editor', 'approver')),
  regions TEXT NOT NULL DEFAULT '',
  added_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  added_by TEXT NOT NULL
);

-- Alt som gjøres i appen: forslag (med lenke til pull requesten) og endringer i hvem som har tilgang. Uten IP-adresser
-- og nettleserinfo.
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  subject TEXT,
  details TEXT
);
CREATE INDEX audit_log_actor_at ON audit_log (actor, at);
