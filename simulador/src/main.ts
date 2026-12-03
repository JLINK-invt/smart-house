import 'dotenv/config';
import { createFleetDeviceConfig, readConfig } from './config';
import { RelayDevice } from './devices/relay-device';
import { TemperatureSensor } from './devices/temperature-sensor';
import { log } from './logger';
import { MqttConnection } from './mqtt/mqtt-connection';
import { ProfileEngine } from './profiles/profile-engine';

type Runtime = {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  publishOnce(): Promise<void>;
  start(): Promise<void>;
  stop(): void;
};

function createTemperatureRuntime(
  baseConfig: ReturnType<typeof readConfig>,
  index: number,
): Runtime {
  const config = createFleetDeviceConfig(baseConfig, 'temp', index);
  const mqtt = new MqttConnection(config, {
    clientId: config.TEMPERATURE_MQTT_CLIENT_ID,
    certFile: config.TEMPERATURE_MQTT_CERT_FILE,
    keyFile: config.TEMPERATURE_MQTT_KEY_FILE,
  });
  const sensor = new TemperatureSensor(
    config,
    mqtt,
    undefined,
    undefined,
    undefined,
    new ProfileEngine(
      config.ENABLE_SIMULATION_PROFILES,
      config.SIMULATION_PROFILE,
      `${config.SIMULATION_SEED}:${config.TEMPERATURE_DEVICE_ID}`,
    ),
    mqtt,
  );

  return {
    connect: () => mqtt.connect(),
    disconnect: () => mqtt.disconnect(),
    publishOnce: async () => {
      await sensor.publishTelemetry();
    },
    start: () => sensor.start(),
    stop: () => sensor.stop(),
  };
}

function createRelayRuntime(
  baseConfig: ReturnType<typeof readConfig>,
  index: number,
): Runtime {
  const config = createFleetDeviceConfig(baseConfig, 'relay', index);
  const mqtt = new MqttConnection(config, {
    clientId: config.RELAY_MQTT_CLIENT_ID,
    certFile: config.RELAY_MQTT_CERT_FILE,
    keyFile: config.RELAY_MQTT_KEY_FILE,
    commandTopic: config.relayCommandsTopic,
  });
  const relay = new RelayDevice(
    config,
    mqtt,
    undefined,
    undefined,
    undefined,
    new ProfileEngine(
      config.ENABLE_SIMULATION_PROFILES,
      config.SIMULATION_PROFILE,
      `${config.SIMULATION_SEED}:${config.RELAY_DEVICE_ID}`,
    ),
  );
  mqtt.setCommandHandler((topic, payload) =>
    relay.handleCommand(topic, payload),
  );

  return {
    connect: () => mqtt.connect(),
    disconnect: () => mqtt.disconnect(),
    publishOnce: async () => {
      await relay.publishState();
    },
    start: () => relay.start(),
    stop: () => relay.stop(),
  };
}

async function bootstrap(): Promise<void> {
  const config = readConfig();
  const temperatureCount = Math.ceil(config.SIMULATED_FLEET_SIZE / 2);
  const relayCount = Math.floor(config.SIMULATED_FLEET_SIZE / 2);
  const runtimes = [
    ...Array.from({ length: temperatureCount }, (_, index) =>
      createTemperatureRuntime(config, index + 1),
    ),
    ...Array.from({ length: relayCount }, (_, index) =>
      createRelayRuntime(config, index + 1),
    ),
  ];

  const shutdown = async (signal: string): Promise<void> => {
    log('info', 'simulator.stopping', { signal });
    runtimes.forEach((runtime) => runtime.stop());
    await Promise.all(runtimes.map((runtime) => runtime.disconnect()));
    process.exitCode = 0;
  };
  process.once('SIGINT', () => void shutdown('SIGINT'));
  process.once('SIGTERM', () => void shutdown('SIGTERM'));

  const profileEngine = new ProfileEngine(
    config.ENABLE_SIMULATION_PROFILES,
    config.SIMULATION_PROFILE,
    config.SIMULATION_SEED,
  );
  const activeProfile = profileEngine.activeProfile();
  log('info', 'simulation.profile_status', {
    active: activeProfile?.name ?? null,
    selected: profileEngine.selectedProfile().name,
  });

  await Promise.all(runtimes.map((runtime) => runtime.connect()));

  if (config.PUBLISH_ONCE) {
    await Promise.all(runtimes.map((runtime) => runtime.publishOnce()));
    await Promise.all(runtimes.map((runtime) => runtime.disconnect()));
    return;
  }

  await Promise.all(runtimes.map((runtime) => runtime.start()));
  log('info', 'simulator.started', {
    fleetSize: config.SIMULATED_FLEET_SIZE,
    intervalMs: config.PUBLISH_INTERVAL_MS,
    tenantId: config.TENANT_ID,
  });
}

void bootstrap().catch((error: unknown) => {
  log('error', 'simulator.start_failed', {
    message: error instanceof Error ? error.message : 'Unknown error',
  });
  process.exitCode = 1;
});
