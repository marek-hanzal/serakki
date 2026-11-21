import { z } from "zod";

const numericCell = z.union([
	z.number(),
	z
		.string()
		.regex(/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i)
		.transform(Number),
]);
const timeCell = numericCell.pipe(z.number().nonnegative());

/** Key order is the on-disk TSV column order. */
export const EngineBenchmarkResultSchema = z.strictObject({
	at_utc: z.iso.datetime(),
	scenario: z.string().regex(/^[a-z0-9-]+@[1-9]\d*$/),
	host: z.string().regex(/^[a-z0-9-]+$/),
	ticks: numericCell.pipe(z.number().int().positive()),
	mean_ms: timeCell,
	p50_ms: timeCell,
	p95_ms: timeCell,
	p99_ms: timeCell,
	max_ms: timeCell,
	over_100ms: numericCell.pipe(z.number().int().nonnegative()),
});

export type EngineBenchmarkResultSchema = typeof EngineBenchmarkResultSchema;
export namespace EngineBenchmarkResultSchema {
	export type Type = z.infer<EngineBenchmarkResultSchema>;
}
