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
