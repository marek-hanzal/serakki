import { Effect, Random } from "effect";

import type { JobSchema } from "~/production-job/schema/JobSchema";

/** Bump only when intentionally changing completion random compatibility. */
const JobCompletionRandomVersion = 3;

/**
 * Runs the owned program with the deterministic random stream for one stable job settlement.
 *
 * Retries, blocked delivery and state restore must replay the same random
 * choices. Wall-clock state is deliberately excluded.
 */
export const makeJobSettlementRandomFx = Effect.fnUntraced(function* <Result, Error, Requirements>({
	job,
	lineUid,
	program,
}: {
	job: JobSchema.Type;
	lineUid: string;
	program: Effect.Effect<Result, Error, Requirements>;
}) {
	return yield* program.pipe(
		Random.withSeed(
			`serakki:job-completion:v${JobCompletionRandomVersion}:${job.id}:${job.ownerItemId}:${lineUid}`,
		),
	);
});
