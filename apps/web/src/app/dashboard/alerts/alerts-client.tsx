"use client";

import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { mergeAlertStatus, parseAlertStatusEvent } from "@/lib/alert-realtime";
import {
  getAlerts,
  getNotificationInbox,
  updateNotificationPreference,
  markNotificationRead,
  transitionAlert,
  updateAlertRule,
  type Alert,
  type AlertRule,
  type AlertRuleUpdate,
  type NotificationInbox,
  type NotificationPreference,
  type Organization,
} from "@/lib/api";

type OrganizationAlerts = {
  organization: Organization;
  alerts: Alert[];
  inbox: NotificationInbox;
  rules: AlertRule[];
  preferences: NotificationPreference[];
};

export function AlertsClient({
  apiOrigin,
  accessToken,
  initial,
}: {
  apiOrigin: string;
  accessToken: string;
  initial: OrganizationAlerts[];
}) {
  const [groups, setGroups] = useState(initial);
  const [state, setState] = useState("");
  const [severity, setSeverity] = useState("");
  const [pending, setPending] = useState<string | null>(null);

  useEffect(() => {
    const socket = io(`${apiOrigin}/spike`, { auth: { accessToken } });
    socket.on("alert.status", (payload: unknown) => {
      const event = parseAlertStatusEvent(payload);
      if (!event) return;
      setGroups((current) =>
        current.map((group) =>
          group.organization.id === event.organizationId
            ? { ...group, alerts: mergeAlertStatus(group.alerts, event) }
            : group,
        ),
      );
    });
    socket.on("notification.inbox", (payload: { organizationId?: unknown }) => {
      if (typeof payload?.organizationId !== "string") return;
      void Promise.all([
        getNotificationInbox(accessToken, payload.organizationId),
        getAlerts(accessToken, payload.organizationId),
      ]).then(([inbox, alerts]) => {
        setGroups((current) =>
          current.map((group) =>
            group.organization.id === payload.organizationId
              ? { ...group, inbox, alerts }
              : group,
          ),
        );
      });
    });
    return () => {
      socket.disconnect();
    };
  }, [accessToken, apiOrigin]);

  async function act(
    organizationId: string,
    alertId: string,
    action: "acknowledge" | "resolve" | "silence",
  ) {
    setPending(`${alertId}:${action}`);
    try {
      const alert = await transitionAlert(
        accessToken,
        organizationId,
        alertId,
        action,
      );
      setGroups((current) =>
        current.map((group) =>
          group.organization.id === organizationId
            ? {
                ...group,
                alerts: [
                  alert,
                  ...group.alerts.filter(({ id }) => id !== alert.id),
                ],
              }
            : group,
        ),
      );
    } finally {
      setPending(null);
    }
  }

  async function read(organizationId: string, notificationId: string) {
    const notification = await markNotificationRead(
      accessToken,
      organizationId,
      notificationId,
    );
    setGroups((current) =>
      current.map((group) =>
        group.organization.id !== organizationId
          ? group
          : {
              ...group,
              inbox: {
                unreadCount: Math.max(
                  0,
                  group.inbox.unreadCount -
                    (group.inbox.items.find(
                      (item) => item.id === notificationId,
                    )?.readAt
                      ? 0
                      : 1),
                ),
                items: group.inbox.items.map((item) =>
                  item.id === notificationId ? notification : item,
                ),
              },
            },
      ),
    );
  }

  async function calibrate(
    organizationId: string,
    ruleId: string,
    update: AlertRuleUpdate,
  ) {
    setPending(`rule:${ruleId}`);
    try {
      const rule = await updateAlertRule(
        accessToken,
        organizationId,
        ruleId,
        update,
      );
      setGroups((current) =>
        current.map((group) =>
          group.organization.id === organizationId
            ? {
                ...group,
                rules: [
                  rule,
                  ...group.rules.filter(({ id }) => id !== rule.id),
                ],
              }
            : group,
        ),
      );
    } finally {
      setPending(null);
    }
  }

  async function setEmailPreference(
    organizationId: string,
    event: NotificationPreference["event"],
    severity: NotificationPreference["severity"],
    enabled: boolean,
  ) {
    const preference = {
      channel: "email" as const,
      event,
      severity,
      enabled,
    };
    setPending(`preference:${organizationId}:${event}:${severity}`);
    try {
      const updated = await updateNotificationPreference(
        accessToken,
        organizationId,
        preference,
      );
      setGroups((current) =>
        current.map((group) =>
          group.organization.id === organizationId
            ? {
                ...group,
                preferences: [
                  updated,
                  ...group.preferences.filter(
                    (item) =>
                      item.channel !== updated.channel ||
                      item.event !== updated.event ||
                      item.severity !== updated.severity,
                  ),
                ],
              }
            : group,
        ),
      );
    } finally {
      setPending(null);
    }
  }

  return (
    <>
      <div className="inventory-filters">
        <label>
          Estado
          <select
            value={state}
            onChange={(event) => setState(event.target.value)}
          >
            <option value="">Todos</option>
            <option value="open">Abierta</option>
            <option value="acknowledged">Reconocida</option>
            <option value="resolved">Resuelta</option>
            <option value="silenced">Silenciada</option>
          </select>
        </label>
        <label>
          Severidad
          <select
            value={severity}
            onChange={(event) => setSeverity(event.target.value)}
          >
            <option value="">Todas</option>
            <option value="critical">Crítica</option>
            <option value="high">Alta</option>
            <option value="medium">Media</option>
            <option value="low">Baja</option>
          </select>
        </label>
      </div>
      <section
        className="organization-list"
        aria-label="Alertas por organización"
      >
        {groups.map(({ organization, alerts, inbox, rules, preferences }) => {
          const canAct = ["owner", "admin", "operator"].includes(
            organization.role,
          );
          const canCalibrate = ["owner", "admin"].includes(organization.role);
          const visible = alerts.filter(
            (alert) =>
              (!state || alert.state === state) &&
              (!severity || alert.severity === severity),
          );
          return (
            <article
              className="organization-card device-card"
              key={organization.id}
            >
              <header>
                <div>
                  <span className="aero-kicker">{organization.role}</span>
                  <h2>{organization.name}</h2>
                </div>
                <strong>
                  {visible.length} alertas · {inbox.unreadCount} sin leer
                </strong>
              </header>
              {inbox.items
                .filter((item) => !item.readAt)
                .slice(0, 3)
                .map((notification) => (
                  <div className="device-row" key={notification.id}>
                    <div className="device-state">
                      <strong>{notification.title}</strong>
                      <span>{notification.body}</span>
                    </div>
                    <button
                      className="text-button"
                      onClick={() =>
                        void read(organization.id, notification.id)
                      }
                    >
                      Marcar leída
                    </button>
                  </div>
                ))}
              {visible.length ? (
                <div className="device-list">
                  {visible.map((alert) => (
                    <div className="device-row" key={alert.id}>
                      <div className="device-state">
                        <strong>
                          {alert.severity} · {alert.state}
                        </strong>
                        <span>{alert.message}</span>
                        <span>
                          {alert.metric}: {alert.observedValue} ·{" "}
                          {new Date(alert.openedAt).toLocaleString("es-ES")}
                        </span>
                      </div>
                      {canAct ? (
                        <div className="device-actions">
                          {alert.state === "open" ? (
                            <button
                              className="text-button"
                              disabled={pending === `${alert.id}:acknowledge`}
                              onClick={() =>
                                void act(
                                  organization.id,
                                  alert.id,
                                  "acknowledge",
                                )
                              }
                            >
                              Reconocer
                            </button>
                          ) : null}
                          {["open", "acknowledged"].includes(alert.state) ? (
                            <button
                              className="text-button"
                              disabled={pending === `${alert.id}:silence`}
                              onClick={() =>
                                void act(organization.id, alert.id, "silence")
                              }
                            >
                              Silenciar
                            </button>
                          ) : null}
                          {alert.state !== "resolved" ? (
                            <button
                              className="aero-button"
                              disabled={pending === `${alert.id}:resolve`}
                              onClick={() =>
                                void act(organization.id, alert.id, "resolve")
                              }
                            >
                              Resolver
                            </button>
                          ) : null}
                        </div>
                      ) : (
                        <span className="organization-note">Solo lectura</span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="organization-note">
                  No hay alertas con estos filtros.
                </p>
              )}
              {canCalibrate ? (
                <section
                  className="device-list"
                  aria-label={`Calibración de ${organization.name}`}
                >
                  <h3>Calibración de reglas</h3>
                  {rules.map((rule) => (
                    <form
                      className="device-row"
                      key={rule.id}
                      onSubmit={(event) => {
                        event.preventDefault();
                        const fields = new FormData(event.currentTarget);
                        const value = (name: string) =>
                          Number(fields.get(name));
                        void calibrate(organization.id, rule.id, {
                          enabled: fields.get("enabled") === "on",
                          severity: String(
                            fields.get("severity"),
                          ) as AlertRule["severity"],
                          cooldownSeconds: value("cooldownSeconds"),
                          ...(rule.type === "threshold"
                            ? {
                                operator: String(
                                  fields.get("operator"),
                                ) as AlertRule["operator"],
                                threshold: value("threshold"),
                                durationSeconds: value("durationSeconds"),
                                hysteresis: value("hysteresis"),
                              }
                            : {}),
                        });
                      }}
                    >
                      <div className="device-state">
                        <strong>{rule.name}</strong>
                        <span>
                          {rule.type === "threshold"
                            ? `${rule.metric} ${rule.operator} ${rule.threshold}`
                            : "Dispositivo sin conexión"}
                        </span>
                      </div>
                      <div className="inventory-filters">
                        <label>
                          Activa
                          <input
                            name="enabled"
                            type="checkbox"
                            defaultChecked={rule.enabled}
                          />
                        </label>
                        <label>
                          Severidad
                          <select name="severity" defaultValue={rule.severity}>
                            <option value="low">Baja</option>
                            <option value="medium">Media</option>
                            <option value="high">Alta</option>
                            <option value="critical">Crítica</option>
                          </select>
                        </label>
                        <label>
                          Cooldown
                          <input
                            name="cooldownSeconds"
                            type="number"
                            min="0"
                            max="86400"
                            defaultValue={rule.cooldownSeconds}
                          />
                        </label>
                        {rule.type === "threshold" ? (
                          <>
                            <label>
                              Operador
                              <select
                                name="operator"
                                defaultValue={rule.operator}
                              >
                                <option value="gt">&gt;</option>
                                <option value="gte">≥</option>
                                <option value="lt">&lt;</option>
                                <option value="lte">≤</option>
                              </select>
                            </label>
                            <label>
                              Umbral
                              <input
                                name="threshold"
                                type="number"
                                step="any"
                                defaultValue={rule.threshold}
                              />
                            </label>
                            <label>
                              Duración
                              <input
                                name="durationSeconds"
                                type="number"
                                min="0"
                                max="86400"
                                defaultValue={rule.durationSeconds}
                              />
                            </label>
                            <label>
                              Histéresis
                              <input
                                name="hysteresis"
                                type="number"
                                min="0"
                                step="any"
                                defaultValue={rule.hysteresis}
                              />
                            </label>
                          </>
                        ) : null}
                        <button
                          className="aero-button"
                          disabled={pending === `rule:${rule.id}`}
                        >
                          Guardar
                        </button>
                      </div>
                    </form>
                  ))}
                </section>
              ) : null}
              <section
                className="device-list"
                aria-label={`Preferencias de ${organization.name}`}
              >
                <h3>Correo de alertas</h3>
                <p className="organization-note">
                  De forma predeterminada se envían alertas altas y críticas.
                </p>
                {(["open", "acknowledged", "resolved", "silenced"] as const).map(
                  (event) => (
                    <div className="device-row" key={event}>
                      <div className="device-state">
                        <strong>
                          {({
                            open: "Apertura",
                            acknowledged: "Reconocimiento",
                            resolved: "Resolución",
                            silenced: "Silencio",
                          } as const)[event]}
                        </strong>
                      </div>
                      <div className="device-actions">
                        {(["low", "medium", "high", "critical"] as const).map(
                          (level) => {
                            const explicit = preferences.find(
                              (item) =>
                                item.channel === "email" &&
                                item.event === event &&
                                item.severity === level,
                            );
                            const enabled = explicit?.enabled ?? ["high", "critical"].includes(level);
                            const key = `preference:${organization.id}:${event}:${level}`;
                            return (
                              <label key={level}>
                                <input
                                  type="checkbox"
                                  checked={enabled}
                                  disabled={pending === key}
                                  onChange={(input) =>
                                    void setEmailPreference(
                                      organization.id,
                                      event,
                                      level,
                                      input.target.checked,
                                    )
                                  }
                                />{" "}
                                {level}
                              </label>
                            );
                          },
                        )}
                      </div>
                    </div>
                  ),
                )}
              </section>
            </article>
          );
        })}
      </section>
    </>
  );
}
