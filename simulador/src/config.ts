import { z } from 'zod';

const booleanFromEnvironment = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const environmentSchema = z.object({
  MQTT_URL: z
    .string()
    .url()
    .refine((value) => new URL(value).protocol === 'mqtts:', {
      message: 'MQTT_URL must use mqtts://',
    })
    .default('mqtts://localhost:8883'),
  MQTT_CA_FILE: z.string().min(1).default('../infra/local/certs/ca.crt'),
  MQTT_DEVICE_CERT_DIRECTORY: z.string().min(1).default('../infra/local/certs'),
  MQTT_SESSION_EXPIRY_SECONDS: z.coerce
    .number()
    .int()
    .min(1)
    .max(86_400)
    .default(3_600),
  MQTT_RECONNECT_PERIOD_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(60_000)
    .default(1_000),
  TEMPERATURE_MQTT_CLIENT_ID: z
    .string()
    .min(1)
    .max(128)
    .default('smart-house-temperature'),
  TEMPERATURE_MQTT_CERT_FILE: z
    .string()
    .min(1)
    .default('../infra/local/certs/device-temp-001.crt'),
  TEMPERATURE_MQTT_KEY_FILE: z
    .string()
    .min(1)
    .default('../infra/local/certs/device-temp-001.key'),
  RELAY_MQTT_CLIENT_ID: z.string().min(1).max(128).default('smart-house-relay'),
  RELAY_MQTT_CERT_FILE: z
    .string()
    .min(1)
    .default('../infra/local/certs/device-relay-001.crt'),
  RELAY_MQTT_KEY_FILE: z
    .string()
    .min(1)
    .default('../infra/local/certs/device-relay-001.key'),
  TENANT_ID: z.string().min(1).max(64).default('demo'),
  TEMPERATURE_DEVICE_ID: z.string().min(1).max(128).default('temp-001'),
  RELAY_DEVICE_ID: z.string().min(1).max(128).default('relay-001'),
  SIMULATED_FLEET_SIZE: z.coerce.number().int().min(2).max(49).default(2),
  PUBLISH_INTERVAL_MS: z.coerce.number().int().min(100).default(30_000),
  COMMAND_PROCESSING_DELAY_MS: z.coerce
    .number()
    .int()
    .min(0)
    .max(30_000)
    .default(100),
  PUBLISH_ONCE: booleanFromEnvironment,
  ENABLE_SIMULATION_PROFILES: booleanFromEnvironment,
  SIMULATION_PROFILE: z
    .enum([
      'normal',
      'duplicate-messages',
      'invalid-payloads',
      'unstable-network',
      'relay-failures',
      'burst',
    ])
    .default('normal'),
  SIMULATION_SEED: z.string().min(1).max(128).default('smart-house'),
});

export type SimulatorConfig = z.infer<typeof environmentSchema> & {
  temperatureTelemetryTopic: string;
  relayTelemetryTopic: string;
  relayCommandsTopic: string;
  relayAcksTopic: string;
};

type FleetDeviceType = 'temp' | 'relay';

export function createFleetDeviceConfig(
  config: SimulatorConfig,
  type: FleetDeviceType,
  index: number,
): SimulatorConfig {
  const suffix = String(index).padStart(3, '0');
  const deviceId = `${type}-${suffix}`;
  const topicPrefix = `tenants/${config.TENANT_ID}/devices`;
  const certificate = `${config.MQTT_DEVICE_CERT_DIRECTORY}/device-${type}-${suffix}`;

  return {
    ...config,
    TEMPERATURE_MQTT_CLIENT_ID:
      type === 'temp'
        ? `smart-house-temperature-${suffix}`
        : config.TEMPERATURE_MQTT_CLIENT_ID,
    TEMPERATURE_MQTT_CERT_FILE:
      type === 'temp'
        ? `${certificate}.crt`
        : config.TEMPERATURE_MQTT_CERT_FILE,
    TEMPERATURE_MQTT_KEY_FILE:
      type === 'temp' ? `${certificate}.key` : config.TEMPERATURE_MQTT_KEY_FILE,
    RELAY_MQTT_CLIENT_ID:
      type === 'relay'
        ? `smart-house-relay-${suffix}`
        : config.RELAY_MQTT_CLIENT_ID,
    RELAY_MQTT_CERT_FILE:
      type === 'relay' ? `${certificate}.crt` : config.RELAY_MQTT_CERT_FILE,
    RELAY_MQTT_KEY_FILE:
      type === 'relay' ? `${certificate}.key` : config.RELAY_MQTT_KEY_FILE,
    TEMPERATURE_DEVICE_ID:
      type === 'temp' ? deviceId : config.TEMPERATURE_DEVICE_ID,
    RELAY_DEVICE_ID: type === 'relay' ? deviceId : config.RELAY_DEVICE_ID,
    temperatureTelemetryTopic: `${topicPrefix}/${
      type === 'temp' ? deviceId : config.TEMPERATURE_DEVICE_ID
    }/telemetry`,
    relayTelemetryTopic: `${topicPrefix}/${
      type === 'relay' ? deviceId : config.RELAY_DEVICE_ID
    }/telemetry`,
    relayCommandsTopic: `${topicPrefix}/${
      type === 'relay' ? deviceId : config.RELAY_DEVICE_ID
    }/commands`,
    relayAcksTopic: `${topicPrefix}/${
      type === 'relay' ? deviceId : config.RELAY_DEVICE_ID
    }/command-acks`,
  };
}

export function readConfig(
  values: NodeJS.ProcessEnv = process.env,
): SimulatorConfig {
  const environment = environmentSchema.parse(values);
  const topicPrefix = `tenants/${environment.TENANT_ID}/devices`;

  return {
    ...environment,
    temperatureTelemetryTopic: `${topicPrefix}/${environment.TEMPERATURE_DEVICE_ID}/telemetry`,
    relayTelemetryTopic: `${topicPrefix}/${environment.RELAY_DEVICE_ID}/telemetry`,
    relayCommandsTopic: `${topicPrefix}/${environment.RELAY_DEVICE_ID}/commands`,
    relayAcksTopic: `${topicPrefix}/${environment.RELAY_DEVICE_ID}/command-acks`,
  };
}
