import { Effect } from "effect";

import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import type { ReactionWork } from "~/reaction/type/ReactionWork";
import { selectSimulationSpacesFn } from "~/game-tick/fn/selectSimulationSpacesFn";

interface ReplayRuntimeStepsProps {
	readonly elapsedMs: number;
	readonly runtime: RuntimeSchema.Type;
}

interface ReplayRuntimeStepsResult {
	readonly facts: readonly EngineFact[];
	readonly runtime: RuntimeSchema.Type;
	readonly reactions: ReactionWork;
}

/** Replays every fixed step over one locked runtime draft, retaining ordered facts. */
export const replayRuntimeStepsFx = Effect.fnUntraced(function* ({
	elapsedMs,
	runtime,
}: ReplayRuntimeStepsProps) {
	if (elapsedMs % SimulationStepMs !== 0) {
		return yield* Effect.die(
			new Error(`Tick advancement ${elapsedMs}ms is not divisible by ${SimulationStepMs}ms.`),
		);
	}

	const totalSteps = elapsedMs / SimulationStepMs;
	let draft = runtime;
	const facts: EngineFact[] = [];
	let evaluations = 0,
		attempts = 0,
		waves = 0,
		rejections = 0;

	for (let stepIndex = 0; stepIndex < totalSteps; stepIndex += 1) {
		const { spaces, nextCursor } = selectSimulationSpacesFn(draft);
		const step = yield* advanceRuntimeStepFx(draft, spaces);
		draft = {
			...step.runtime,
			spaceSimulationCursor: nextCursor,
		};
		facts.push(...step.facts);
		evaluations += step.reactions.evaluations;
		attempts += step.reactions.attempts;
		waves += step.reactions.waves;
		rejections += step.reactions.rejections;
	}

	return {
		facts,
		reactions: {
			evaluations,
			attempts,
			waves,
			rejections,
		},
		runtime: draft,
	} satisfies ReplayRuntimeStepsResult;
});
