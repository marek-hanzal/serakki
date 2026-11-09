import { Effect } from "effect";

import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { selectSimulationSpacesFn } from "~/game-tick/fn/selectSimulationSpacesFn";

interface ReplayRuntimeStepsProps {
	readonly elapsedMs: number;
	readonly runtime: RuntimeSchema.Type;
}

interface ReplayRuntimeStepsResult {
	readonly facts: readonly EngineFact[];
	readonly runtime: RuntimeSchema.Type;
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

	for (let stepIndex = 0; stepIndex < totalSteps; stepIndex += 1) {
		const { spaces, nextCursor } = selectSimulationSpacesFn(draft);
		const step = yield* advanceRuntimeStepFx(draft, spaces);
		draft = {
			...step.runtime,
			spaceSimulationCursor: nextCursor,
		};
		for (const fact of step.facts) facts.push(fact);
	}

	return {
		facts,
		runtime: draft,
	} satisfies ReplayRuntimeStepsResult;
});
