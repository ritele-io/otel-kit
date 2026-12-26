const { ExporterType, OtlpProtocol, Telemetry } = require("@ritele/otel-kit");

Telemetry.start({
  serviceName: "name-in-code",
  traces: { exporter: ExporterType.OTLP, otlp: { protocol: OtlpProtocol.HTTP_JSON } },
});
