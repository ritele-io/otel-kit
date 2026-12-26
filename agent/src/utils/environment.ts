import { AgentEnvironmentVariable } from "../enums/agent-environment-variable.enum";

export function readEnvironment(name: AgentEnvironmentVariable): string | undefined {
  return process.env[name]?.trim() || undefined;
}

export function readList(name: AgentEnvironmentVariable): string[] | undefined {
  return readEnvironment(name)
    ?.split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function readServiceName(): string | undefined {
  const attribute = readList(AgentEnvironmentVariable.RESOURCE_ATTRIBUTES)
    ?.find((pair) => pair.startsWith("service.name="))
    ?.slice("service.name=".length);

  return readEnvironment(AgentEnvironmentVariable.SERVICE_NAME) ?? attribute;
}
