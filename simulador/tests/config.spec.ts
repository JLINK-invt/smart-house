import { createFleetDeviceConfig, readConfig } from '../src/config';

describe('simulator configuration', () => {
  it('builds isolated topics for both devices', () => {
    const config = readConfig({});

    expect(config.temperatureTelemetryTopic).toBe(
      'tenants/demo/devices/temp-001/telemetry',
    );
    expect(config.relayTelemetryTopic).toBe(
      'tenants/demo/devices/relay-001/telemetry',
    );
    expect(config.relayCommandsTopic).toBe(
      'tenants/demo/devices/relay-001/commands',
    );
    expect(config.relayAcksTopic).toBe(
      'tenants/demo/devices/relay-001/command-acks',
    );
  });

  it('rejects publication intervals that would flood the broker', () => {
    expect(() => readConfig({ PUBLISH_INTERVAL_MS: '10' })).toThrow();
  });

  it('validates profile names and simulation seeds', () => {
    expect(() => readConfig({ SIMULATION_PROFILE: 'unknown' })).toThrow();
    expect(() => readConfig({ SIMULATION_SEED: '' })).toThrow();
    expect(
      readConfig({ SIMULATION_SEED: 'repeatable-run' }).SIMULATION_SEED,
    ).toBe('repeatable-run');
  });

  it('derives unique mTLS identities and topics for a fleet device', () => {
    const device = createFleetDeviceConfig(readConfig({}), 'relay', 10);

    expect(device.RELAY_DEVICE_ID).toBe('relay-010');
    expect(device.RELAY_MQTT_CLIENT_ID).toBe('smart-house-relay-010');
    expect(device.RELAY_MQTT_CERT_FILE).toBe(
      '../infra/local/certs/device-relay-010.crt',
    );
    expect(device.relayCommandsTopic).toBe(
      'tenants/demo/devices/relay-010/commands',
    );
  });

  it('reserves a local broker connection for the ingestion worker', () => {
    expect(() => readConfig({ SIMULATED_FLEET_SIZE: '1' })).toThrow();
    expect(() => readConfig({ SIMULATED_FLEET_SIZE: '50' })).toThrow();
    expect(
      readConfig({ SIMULATED_FLEET_SIZE: '20' }).SIMULATED_FLEET_SIZE,
    ).toBe(20);
  });
});
