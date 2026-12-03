# Simulated pilot rehearsal

This rehearsal validates the Sprint 9 workflow with 20 local MQTT identities before a pilot is attempted. It is not evidence of production readiness and does not close the real-pilot tasks.

## Scope

- 20 local devices: 10 temperature sensors and 10 relays. The local broker caps
  the fleet at 49 devices so the worker can retain one of its 50 connections.
- Unique mTLS certificate, client ID, and MQTT topic prefix per device.
- Local API, worker, PostgreSQL/TimescaleDB, Redis, Mosquitto, Prometheus, and Grafana.
- Existing alert, notification, command, and incident runbook flows.

## Run

```bash
SIMULATED_FLEET_SIZE=20 pnpm mqtt:certs
pnpm infra:up
pnpm db:migrate
pnpm dev
```

In a second terminal, keep the fleet active for the agreed observation window:

```bash
pnpm simulator:pilot
```

Run the normal, duplicate-message, unstable-network, invalid-payload, relay-failure, and burst profiles separately. Use a unique `SIMULATION_SEED` for every evidence run and preserve the command line with its start and end timestamps.

## Evidence record

For every rehearsal, record outside the repository:

| Field | Required value |
| --- | --- |
| Git commit | Exact SHA under test |
| Operator and time window | Owner, UTC start, UTC end |
| Profile and seed | Profile name, seed, interval, fleet size |
| Services | `docker compose ... ps` output |
| Metrics | Grafana screenshots or exported queries for throughput, p95, backlog, notifications, and worker errors |
| Device checks | Connected identities, online/offline transitions, and a representative command/ACK |
| Alert checks | One sustained condition, acknowledgement or silence, recovery, and no replacement incident |
| Resilience checks | Duplicate, malformed, reconnect, and failed-ACK outcomes |
| Result | Pass/fail, defects, owner, severity, and retest reference |

Finish every run with `pnpm db:verify:telemetry` and stop the local environment with `pnpm infra:down`.

## Exit criteria

The rehearsal passes only when all 20 identities connect using mTLS, valid telemetry continues through each profile, tenant-scoped data remains isolated, commands have a final state, and a recovered acknowledged or silenced alert remains the same incident. Any Critical or High finding blocks the real pilot.
