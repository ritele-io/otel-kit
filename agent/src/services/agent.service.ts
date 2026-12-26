import { isMainThread } from "node:worker_threads";
import { Telemetry } from "@ritele/otel-kit";
import AgentConfigFactory from "../factories/agent-config.factory";
import { findAppPackage } from "../utils/app-package";
import ActivationService from "./activation.service";

// read by the service's own otel-kit from 0.14, whose Telemetry.start() then does nothing
const AGENT_RUNNING = Symbol.for("@ritele/otel-kit.agentRunning");

class AgentService {
  static start(): void {
    const entry = process.argv[1];

    if (!isMainThread || !ActivationService.isApplication(entry)) {
      return;
    }

    const app = findAppPackage(entry);
    const decision = ActivationService.decide(app);

    if (!decision.start) {
      AgentService.log(`not started, ${decision.reason}`);

      return;
    }

    const config = AgentConfigFactory.createConfig(app);

    Telemetry.start(config);

    if (Telemetry.isStarted) {
      (globalThis as unknown as Record<symbol, boolean>)[AGENT_RUNNING] = true;
      AgentService.log(`started for ${config.serviceName}`);
    }
  }

  // stderr, since the output of a script the service runs may be read by another program
  private static log(message: string): void {
    process.stderr.write(`ritele-agent: ${message}\n`);
  }
}

export default AgentService;
