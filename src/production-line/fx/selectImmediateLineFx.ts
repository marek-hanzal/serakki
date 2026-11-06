import { Effect, Random } from "effect";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { ConditionDefinitions } from "~/condition/type/ConditionDefinitions";
import type { InputRun } from "~/production-input/type/InputRun";
import { evaluateLineFx } from "./evaluateLineFx";
export namespace selectImmediateLineFx {
	export interface Candidate {
		readonly line: LineSchema.Type;
		readonly available?: string;
		readonly weight: number;
		readonly executionUid: string;
	}
	export interface Props {
		readonly definitions: ConditionDefinitions;
		readonly subjectItemId?: string;
		readonly candidates: readonly Candidate[];
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly randomSeed?: string;
		readonly conditionRuntime?: RuntimeSchema.Type;
		readonly conditionSubject?: RuntimeItemSchema.Type;
		readonly priorInput?: readonly InputRun.Plan[];
	}
}
interface ReadyCandidate extends selectImmediateLineFx.Candidate {
	readonly input: readonly InputRun.Plan[];
}

const emptyInput: readonly InputRun.Plan[] = [];

/** Readiness filters the whole pool; one stable draw selects both the Line and its exact input plan. */
export const selectImmediateLineFx = Effect.fnUntraced(function* ({
	subjectItemId,
	candidates,
	origin,
	runtime,
	randomSeed,
	definitions,
	priorInput,
	conditionRuntime,
	conditionSubject,
}: selectImmediateLineFx.Props) {
	const pool: ReadyCandidate[] = [];
	for (const candidate of candidates) {
		if (candidate.available === undefined && candidate.line.input.length === 0) {
			const ready = {
				...candidate,
				input: emptyInput,
			};
			if (candidates.length === 1) return ready;
			pool.push(ready);
			continue;
		}
		const evaluated = yield* evaluateLineFx({
			definitions,
			line: candidate.line,
			available: candidate.available,
			explain: false,
			ownerItemId: subjectItemId,
			executionUid: candidate.executionUid,
			origin,
			runtime,
			materialSource: "world",
			priorInput,
			conditionRuntime,
			subject: conditionSubject,
		});
		if (evaluated.plan !== undefined)
			pool.push({
				...candidate,
				input: evaluated.plan.input,
			});
	}
	if (pool.length < 2) return pool[0];
	const selection = Random.nextBetween(
		0,
		pool.reduce((sum, candidate) => sum + candidate.weight, 0),
	);
	let draw = yield* randomSeed === undefined
		? selection
		: selection.pipe(
				Random.withSeed(
					JSON.stringify([
						"immediate-line-selection",
						randomSeed,
					]),
				),
			);
	for (const candidate of pool) {
		draw -= candidate.weight;
		if (draw < 0) return candidate;
	}
	return pool[pool.length - 1];
});
