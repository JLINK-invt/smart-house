BEGIN;

CREATE TABLE notification_preferences (
  organization_id UUID NOT NULL,
  user_id UUID NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email')),
  event TEXT NOT NULL CHECK (event IN ('open', 'acknowledged', 'resolved', 'silenced')),
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  enabled BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id, channel, event, severity),
  FOREIGN KEY (organization_id, user_id)
    REFERENCES memberships (organization_id, user_id)
    ON DELETE CASCADE
);

INSERT INTO schema_migrations (version)
VALUES ('0020_notification_preferences')
ON CONFLICT DO NOTHING;

COMMIT;
