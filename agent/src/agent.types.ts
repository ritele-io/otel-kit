export interface IAppPackage {
  path: string;
  name?: string;
  dependencies: Record<string, string>;
}

export interface IAgentDecision {
  start: boolean;
  reason?: string;
}
