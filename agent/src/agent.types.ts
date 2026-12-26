export interface IAppPackage {
  path: string;
  version?: string;
  dependencies: Record<string, string>;
}

export interface IActivation {
  serviceName: string;
  app?: IAppPackage;
}
