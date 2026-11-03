/** Nearest-rank percentiles; the budget is the canonical fixed quantum, not wall-time debt. */
export const summarizeEngineBenchmarkFn = (values: readonly number[], budget: number) => {
	const sorted = [
		...values,
	].sort((a, b) => a - b);
	return {
		mean: values.reduce((sum, value) => sum + value, 0) / values.length,
		p50: sorted[Math.max(0, Math.ceil(values.length * 0.5) - 1)],
		p95: sorted[Math.max(0, Math.ceil(values.length * 0.95) - 1)],
		p99: sorted[Math.max(0, Math.ceil(values.length * 0.99) - 1)],
		max: sorted[sorted.length - 1],
		overBudget: (values.filter((value) => value > budget).length * 100) / values.length,
	};
};
