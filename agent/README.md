# Ritele Node agent

otel-kit as a preload, so a Node service is traced without a dependency, a code change or an image rebuild.

```bash
NODE_OPTIONS="--require /agent/register.js" OTEL_EXPORTER_OTLP_ENDPOINT=http://ritele:4318 OTEL_SERVICE_NAME=orders node server.js
```

Mount `/agent` read-only and before setting `NODE_OPTIONS`: with the file missing, every `node` process in the container fails to start. To roll back, unset `NODE_OPTIONS`.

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
| `RITELE_AGENT` | `auto`: stands down where the service depends on otel-kit or another tracer. Any other value turns it off |
| `OTEL_SERVICE_NAME` | required; the operator sets it |
| `RITELE_PEERS` | none; `api.paystack.co=paystack,*.example.com=example` |
| `RITELE_IGNORE_PATHS` | `/health,/health/livez,/health/readyz,/healthz,/livez,/readyz,/metrics`, matched exactly |
| `RITELE_DOC_TRACE_RATIO` | `0.02` |
| `OTEL_LOGS_EXPORTER` | off; `otlp` sends pino, winston and bunyan lines |

Set them on the container: the agent starts before the service reads its `.env` file.

## Limits

- Node 18.19+ or 20.6+. On older versions the service runs untouched.
- It adds about 100 MB of memory and up to a second of start-up. Check memory limits first.
- Knex pools are not measured; call `observeConnectionPool` in the service.
- A bundled service with no `package.json` cannot be checked for a tracer of its own. Set `RITELE_AGENT=off` if it has one.

## Tests

`npm test`, after `npm install` in each folder of `test/apps`. `AGENT_TEST_NODE=<path>` runs the services on another Node.

`test/cluster` proves the operator route: build its four images, load them and the agent into a kind cluster that has the operator, start Ritele and Kafka as containers on the `kind` network, apply `workloads.yaml` with their addresses in place of `RITELE_IP` and `KAFKA_IP`, annotate the `shop` namespace and restart it, call `checkout`, then run `node test/cluster/check.mjs <ritele url>`.
