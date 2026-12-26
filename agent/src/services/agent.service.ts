import { Telemetry } from "@ritele/otel-kit";
import { IActivation } from "../agent.types";
import AgentConfigFactory from "../factories/agent-config.factory";
import { log } from "../utils/log";

class AgentService {
  static start(activation: IActivation): void {
    Telemetry.start(AgentConfigFactory.createConfig(activation));

    if (Telemetry.isStarted) {
      log(`started for ${activation.serviceName}`);
    }
  }
}

export default AgentService;
