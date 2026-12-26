import { FastifyInstrumentation } from "@opentelemetry/instrumentation-fastify";
import { ExporterType, InstrumentationName, OtlpProtocol, QueryRedaction } from "@ritele/otel-kit";
import type { IInstrumentationConfig, ITelemetryConfig } from "@ritele/otel-kit";
import { IAppPackage } from "../agent.types";
import { AgentEnvironmentVariable } from "../enums/agent-environment-variable.enum";
import { installedVersion } from "../utils/app-package";
import { readEnvironment, readList } from "../utils/environment";

const PROBE_PATHS = ["/health", "/healthz", "/livez", "/readyz", "/metrics"];
const DEFAULT_DOC_TRACE_RATIO = 0.02;
const FASTIFY = "fastify";

class AgentConfigFactory {
  static createConfig(app: IAppPackage | undefined): ITelemetryConfig {
    return {
      serviceName: AgentConfigFactory.serviceName(app),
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
        ignoreIncomingPaths: readList(AgentEnvironmentVariable.IGNORE_PATHS) ?? PROBE_PATHS,
        config: {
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

  static serviceName(app: IAppPackage | undefined): string {
    const attribute = readList(AgentEnvironmentVariable.RESOURCE_ATTRIBUTES)
      ?.find((pair) => pair.startsWith("service.name="))
      ?.slice("service.name=".length);

    return readEnvironment(AgentEnvironmentVariable.SERVICE_NAME) ?? attribute ?? app?.name ?? "";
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
