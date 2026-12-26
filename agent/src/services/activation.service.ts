import { basename } from "node:path";
import { IAppPackage } from "../agent.types";
import { AgentEnvironmentVariable } from "../enums/agent-environment-variable.enum";
import { AgentMode } from "../enums/agent-mode.enum";
import { readEnvironment } from "../utils/environment";

const PACKAGE_MANAGERS = /^(npm|npx|yarn|pnpm|pnpx|corepack)(-cli)?(\.c?js)?$/;
const TRACERS = [
  "@ritele/otel-kit",
  "@omob/otel-kit",
  "@opentelemetry/sdk-node",
  "@opentelemetry/sdk-trace-node",
  "@opentelemetry/auto-instrumentations-node",
  "@sentry/node",
  "dd-trace",
  "elastic-apm-node",
  "newrelic",
];

class ActivationService {
  // npm and its kind are Node processes too, and NODE_OPTIONS reaches them before the service they start
  static isApplication(entry: string | undefined): entry is string {
    return entry !== undefined && !PACKAGE_MANAGERS.test(basename(entry));
  }

  static refusal(app: IAppPackage | undefined, serviceName: string | undefined): string | undefined {
    const mode = readEnvironment(AgentEnvironmentVariable.MODE)?.toLowerCase() ?? AgentMode.AUTO;

    if (mode !== AgentMode.AUTO) {
      return `${AgentEnvironmentVariable.MODE}=${mode}`;
    }

    if (
      !readEnvironment(AgentEnvironmentVariable.ENDPOINT) &&
      !readEnvironment(AgentEnvironmentVariable.TRACES_ENDPOINT)
    ) {
      return `${AgentEnvironmentVariable.ENDPOINT} is not set`;
    }

    if (!serviceName) {
      return `${AgentEnvironmentVariable.SERVICE_NAME} is not set`;
    }

    const tracer = app && TRACERS.find((name) => name in app.dependencies);

    return tracer && `the service already depends on ${tracer}`;
  }
}

export default ActivationService;
