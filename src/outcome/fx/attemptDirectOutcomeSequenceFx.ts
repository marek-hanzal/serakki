import { Effect, Random } from "effect";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";
import type { SpaceExecutionIdentity } from "~/space/type/SpaceExecutionIdentity";
import { applyOutcomeTableFx } from "./applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "./resolveOutcomeTableFx";

/** One pinned immediate attempt, with the same rollback as the weighted path. */
export const attemptDirectOutcomeSequenceFx = Effect.fnUntraced(
	function* ({
		definitions,
		subject,
		spaceExecution,
		origin,
		outcome,
		runtime,
	}: {
		readonly definitions: ConditionDefinitions;
		readonly origin: BoardLocationSchema.Type;
		readonly outcome: DirectOutcomeSequenceSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly randomSeed: string;
	} & (
		| {
				readonly subject: RuntimeItemSchema.Type;
				readonly spaceExecution?: never;
		  }
		| {
				readonly subject?: never;
				readonly spaceExecution: SpaceExecutionIdentity;
		  }
	)) {
		const resolved = yield* resolveOutcomeTableFx({
			definitions,
			ownerItemId: subject?.id,
			subject,
			spaceExecution,
			origin,
			contextRuntime: runtime,
			outcome,
			direct: true,
		});
		const applied = yield* applyOutcomeTableFx({
			outcome: resolved,
			runtime,
		});
		if (applied.type === "block") {
			return {
				runtime,
				facts: [],
			} satisfies RuntimeFactResult;
		}
		return {
			runtime: applied.runtime,
			facts:
				applied.effects.length === 0
					? []
					: [
							{
								type: "outcome:applied",
								originItemId: subject?.id,
								...(spaceExecution === undefined
									? {}
									: {
											originSpace: spaceExecution,
										}),
								effects: applied.effects,
							},
						],
		} satisfies RuntimeFactResult;
	},
	(program, { runtime, randomSeed }) =>
		program.pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(runtime),
			}),
			Random.withSeed(randomSeed),
		),
);
