# Ritele Node agent

otel-kit as a preload, so a Node service is traced without a dependency, a code change or an image rebuild.

```bash
NODE_OPTIONS="--require /agent/register.js" OTEL_EXPORTER_OTLP_ENDPOINT=http://ritele:4318 OTEL_SERVICE_NAME=orders node server.js
```

## On Kubernetes

With the [OpenTelemetry Operator](https://opentelemetry.io/docs/platforms/kubernetes/operator/) installed, apply `k8s/instrumentation.yaml`, then:

```bash
kubectl annotate namespace shop instrumentation.opentelemetry.io/inject-nodejs=ritele/ritele
kubectl -n shop rollout restart deployment
```

Pod template annotations describe a service: `resource.opentelemetry.io/ritele.domain`, `resource.opentelemetry.io/ritele.owner`.

**Pin the name of a service Ritele already knows.** The operator sets `OTEL_SERVICE_NAME` from the Deployment, and it wins over a name set in code, so a service whose Deployment is called something else appears as a new component. Set `resource.opentelemetry.io/service.name` on the pod template first.

## Settings

| Variable | Default |
| --- | --- |
| `RITELE_AGENT` | `auto`: stands down where the service depends on otel-kit or another tracer. `on` ignores that, and needs otel-kit 0.14 or none. `off` |
| `OTEL_SERVICE_NAME` | the name in the service's `package.json` |
| `RITELE_PEERS` | none; `api.paystack.co=paystack,*.example.com=example` |
| `RITELE_IGNORE_PATHS` | `/health,/healthz,/livez,/readyz,/metrics` |
| `RITELE_DOC_TRACE_RATIO` | `0.02` |
| `OTEL_LOGS_EXPORTER` | off; `otlp` sends pino, winston and bunyan lines |

Set them on the container: the agent starts before the service reads its `.env` file.

## Limits

- Node 18.19+ or 20.6+. On older versions the service runs untouched.
- Knex pools are not measured; call `observeConnectionPool` in the service.
- A bundled service with no `package.json` cannot be checked for a tracer of its own. Set `RITELE_AGENT=off` if it has one.

## Tests

`npm test`, after `npm install` in each folder of `test/apps`. `AGENT_TEST_NODE=<path>` runs the services on another Node.
