import type { IncomingMessage } from "node:http";
import { FastifyInstrumentation } from "@opentelemetry/instrumentation-fastify";
import { ExporterType, InstrumentationName, OtlpProtocol, QueryRedaction } from "@ritele/otel-kit";
import type { IInstrumentationConfig, ITelemetryConfig } from "@ritele/otel-kit";
import { IActivation, IAppPackage } from "../agent.types";
import { AgentEnvironmentVariable } from "../enums/agent-environment-variable.enum";
import { installedVersion } from "../utils/app-package";
import { readEnvironment, readList } from "../utils/environment";

const PROBE_PATHS = ["/health", "/health/livez", "/health/readyz", "/healthz", "/livez", "/readyz", "/metrics"];
const DEFAULT_DOC_TRACE_RATIO = 0.02;
const FASTIFY = "fastify";

class AgentConfigFactory {
  static createConfig({ serviceName, app }: IActivation): ITelemetryConfig {
    return {
      serviceName,
      serviceVersion: app?.version,
      traces: {
        exporter: ExporterType.OTLP,
        otlp: { protocol: readEnvironment(AgentEnvironmentVariable.PROTOCOL) as OtlpProtocol | undefined },
        redactQuery: QueryRedaction.DROP,
      },
      metrics: { exporter: ExporterType.OTLP, cpuUsage: true },
      ...(readEnvironment(AgentEnvironmentVariable.LOGS_EXPORTER) === ExporterType.OTLP
        ? { logs: { exporter: ExporterType.OTLP } }
        : {}),
      instrumentation: {
        ...AgentConfigFactory.fastify(app),
        config: {
          [InstrumentationName.HTTP]: { ignoreIncomingRequestHook: AgentConfigFactory.ignoreProbes() },
          [InstrumentationName.REDIS]: { dbStatementSerializer: (command: string) => command },
          [InstrumentationName.MYSQL2]: { maskStatement: true },
          [InstrumentationName.IOREDIS]: { dbStatementSerializer: (command: string) => command },
          [InstrumentationName.KNEX]: { maxQueryLength: 0 },
          [InstrumentationName.GRPC]: { ignoreGrpcMethods: ["StreamingPull"] },
          [InstrumentationName.NET]: { enabled: false },
          [InstrumentationName.DNS]: { enabled: false },
        },
      },
      architecture: { docTraceRatio: AgentConfigFactory.docTraceRatio(), peers: AgentConfigFactory.peers() },
    };
  }

  // the kit's ignoreIncomingPaths takes everything under a path, and /health/claims may be a business route
  static ignoreProbes(): (request: IncomingMessage) => boolean {
    const paths = new Set(readList(AgentEnvironmentVariable.IGNORE_PATHS) ?? PROBE_PATHS);

    return (request) => paths.has((request.url ?? "").split("?")[0]);
  }

  static peers(): Record<string, string> {
    const pairs = (readList(AgentEnvironmentVariable.PEERS) ?? []).map((pair) => pair.split("="));

    return Object.fromEntries(pairs.filter(([host, name]) => host && name));
  }

  static docTraceRatio(): number {
    const ratio = Number(readEnvironment(AgentEnvironmentVariable.DOC_TRACE_RATIO) ?? DEFAULT_DOC_TRACE_RATIO);

    return ratio >= 0 && ratio <= 1 ? ratio : DEFAULT_DOC_TRACE_RATIO;
  }

  // @fastify/otel starts at Fastify 4; the plugin it replaced is the only one that names routes on 3
  private static fastify(app: IAppPackage | undefined): IInstrumentationConfig {
    const version = app && FASTIFY in app.dependencies ? installedVersion(app, FASTIFY) : undefined;

    if (version?.startsWith("3.")) {
      return { additional: [new FastifyInstrumentation()] };
    }

    return { enable: [InstrumentationName.FASTIFY] };
  }
}

export default AgentConfigFactory;
