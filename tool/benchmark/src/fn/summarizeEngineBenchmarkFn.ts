/** Nearest-rank percentiles over the measured wall time of individual ticks. */
export const summarizeEngineBenchmarkFn = (samples: readonly number[]) => {
	const sorted = samples.toSorted((a, b) => a - b);
	const percentileFn = (rank: number) => sorted[Math.ceil(sorted.length * rank) - 1];
	return {
		ticks: samples.length,
		mean_ms: samples.reduce((sum, value) => sum + value, 0) / samples.length,
		p50_ms: percentileFn(0.5),
		p95_ms: percentileFn(0.95),
		p99_ms: percentileFn(0.99),
		max_ms: sorted[sorted.length - 1],
		over_100ms: samples.filter((value) => value > 100).length,
	};
};
