import { isMainThread } from "node:worker_threads";
import ActivationService from "./services/activation.service";
import type AgentService from "./services/agent.service";
import { findAppPackage } from "./utils/app-package";
import { readServiceName } from "./utils/environment";
import { log } from "./utils/log";

const entry = process.argv[1];

if (isMainThread && ActivationService.isApplication(entry)) {
  const app = findAppPackage(entry);
  const serviceName = readServiceName();
  const refusal = ActivationService.refusal(app, serviceName);

  if (refusal || !serviceName) {
    log(`not started, ${refusal}`);
  } else {
    // the SDK takes most of the agent's start-up time and memory, so a process that will not use it never loads it
    const service: typeof AgentService = require("./services/agent.service").default;

    service.start({ serviceName, app });
  }
}
