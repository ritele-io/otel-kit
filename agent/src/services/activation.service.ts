import { basename } from "node:path";
import { IAgentDecision, IAppPackage } from "../agent.types";
import { AgentEnvironmentVariable } from "../enums/agent-environment-variable.enum";
import { AgentMode } from "../enums/agent-mode.enum";
import { installedVersion } from "../utils/app-package";
import { readEnvironment } from "../utils/environment";

const PACKAGE_MANAGERS = /^(npm|npx|yarn|pnpm|pnpx|corepack)(-cli)?(\.c?js)?$/;
const KITS = ["@ritele/otel-kit", "@omob/otel-kit"];
const OTHER_TRACERS = [
  "@opentelemetry/sdk-node",
  "@opentelemetry/sdk-trace-node",
  "@opentelemetry/auto-instrumentations-node",
  "@sentry/node",
  "dd-trace",
  "elastic-apm-node",
  "newrelic",
];
// the first kit release whose Telemetry.start() leaves a process the agent runs in alone
const YIELDING_KIT_MINOR = 14;

class ActivationService {
  // npm and its kind are Node processes too, and NODE_OPTIONS reaches them before the service they start
  static isApplication(entry: string | undefined): entry is string {
    return entry !== undefined && !PACKAGE_MANAGERS.test(basename(entry));
  }

  static decide(app: IAppPackage | undefined): IAgentDecision {
    const mode = readEnvironment(AgentEnvironmentVariable.MODE)?.toLowerCase() ?? AgentMode.AUTO;

    if (mode === AgentMode.OFF) {
      return { start: false, reason: `${AgentEnvironmentVariable.MODE}=off` };
    }

    if (
      !readEnvironment(AgentEnvironmentVariable.ENDPOINT) &&
      !readEnvironment(AgentEnvironmentVariable.TRACES_ENDPOINT)
    ) {
      return { start: false, reason: `${AgentEnvironmentVariable.ENDPOINT} is not set` };
    }

    if (!app) {
      return { start: true };
    }

    if (mode === AgentMode.ON) {
      const oldKit = KITS.find((kit) => ActivationService.startsRegardless(app, kit));

      return oldKit
        ? { start: false, reason: `the service's ${oldKit} would start a second SDK; upgrade it to 0.14 or remove it` }
        : { start: true };
    }

    const tracer = [...KITS, ...OTHER_TRACERS].find((name) => name in app.dependencies);

    return tracer ? { start: false, reason: `the service already depends on ${tracer}` } : { start: true };
  }

  private static startsRegardless(app: IAppPackage, kit: string): boolean {
    if (!(kit in app.dependencies)) {
      return false;
    }

    const [major, minor] = (installedVersion(app, kit) ?? "0.0").split(".").map(Number);

    return major === 0 && minor < YIELDING_KIT_MINOR;
  }
}

export default ActivationService;
