const { ExporterType, OtlpProtocol, Telemetry } = require("@omob/otel-kit");

Telemetry.start({
  serviceName: "name-in-code",
  traces: { exporter: ExporterType.OTLP, otlp: { protocol: OtlpProtocol.HTTP_JSON } },
});
