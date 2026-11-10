import { Effect } from "effect";

import type { EngineFact } from "~/game-event/type/EngineFact";
import { expandEngineFactsFn } from "~/game-event/fn/expandEngineFactsFn";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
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
	let originalItemIds: Set<IdSchema.Type> | undefined;

	for (let stepIndex = 0; stepIndex < totalSteps; stepIndex += 1) {
		const { spaces, nextCursor } = selectSimulationSpacesFn(draft);
		const step = yield* advanceRuntimeStepFx(draft, spaces);
		draft = {
			...step.runtime,
			spaceSimulationCursor: nextCursor,
		};
		if (totalSteps === 1)
			return {
				facts: step.facts,
				runtime: draft,
			} satisfies ReplayRuntimeStepsResult;
		if (step.facts.length === 0) continue;
		// Retain only compact event candidates across steps. Nested placement receipts
		// carry full Runtime Items even when the eventual publication needs only IDs.
		for (const fact of expandEngineFactsFn(step.facts)) {
			if (fact.type === GameEventEnumSchema.enum.ItemRemoved) {
				originalItemIds ??= new Set(runtime.items.map((item) => item.id));
				if (!originalItemIds.has(fact.snapshot.id)) continue;
			}
			facts.push(fact);
		}
	}

	return {
		facts,
		runtime: draft,
	} satisfies ReplayRuntimeStepsResult;
});
