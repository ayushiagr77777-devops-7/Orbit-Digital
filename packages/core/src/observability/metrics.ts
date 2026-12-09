// CloudWatch Embedded Metric Format: a log line CloudWatch turns into a metric,
// with no API call and no extra latency. Off locally, on in AWS (METRICS_MODE=emf).
type Unit = 'Count' | 'Milliseconds' | 'None';

export function emitMetric(
  name: string,
  value: number,
  unit: Unit = 'Count',
  dimensions: Record<string, string> = {},
): void {
  if (process.env.METRICS_MODE !== 'emf') return;
  const dimNames = Object.keys(dimensions);
  console.log(
    JSON.stringify({
      _aws: {
        Timestamp: Date.now(),
        CloudWatchMetrics: [
          {
            Namespace: 'OrbitDigital',
            Dimensions: [dimNames],
            Metrics: [{ Name: name, Unit: unit }],
          },
        ],
      },
      ...dimensions,
      [name]: value,
    }),
  );
}
