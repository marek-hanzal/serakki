import { Effect, Random } from "effect";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import { evaluateLineFx } from "~/production-line/fx/evaluateLineFx";
import { applyImmediateLineInputsFx } from "~/production-input/fx/applyImmediateLineInputsFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import type { InputRun } from "~/production-input/type/InputRun";

export namespace attemptImmediateLineFx {
	export interface Candidate {
		readonly line: LineSchema.Type;
		readonly weight: number;
		readonly executionUid: string;
	}
	export interface Props {
		readonly item: RuntimeItemSchema.Type;
		readonly candidates: readonly Candidate[];
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly randomSeed: string;
	}
	export interface Result extends RuntimeFactResult {
		readonly type: "success" | "noop" | "unavailable" | "block";
	}
}

interface ReadyCandidate extends attemptImmediateLineFx.Candidate {
	readonly input: readonly InputRun.Plan[];
}

/** Readiness filters the whole pool; one stable draw selects both the Line and its exact input plan. */
const selectReadyLineFx = Effect.fnUntraced(function* ({
	item,
	candidates,
	origin,
	runtime,
	randomSeed,
}: attemptImmediateLineFx.Props) {
	const pool: ReadyCandidate[] = [];
	for (const candidate of candidates) {
		const evaluated = yield* evaluateLineFx({
			definitions: item.item,
			line: candidate.line,
			ownerItemId: item.id,
			executionUid: candidate.executionUid,
			origin,
			runtime,
			materialSource: "world",
		});
		if (evaluated.plan !== undefined)
			pool.push({
				...candidate,
				input: evaluated.plan.input,
			});
	}
	if (pool.length < 2) return pool[0];
	let draw = yield* Random.nextBetween(
		0,
		pool.reduce((sum, candidate) => sum + candidate.weight, 0),
	).pipe(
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

/** One pinned attempt commits payments and all nested Outcomes together, or exposes no changes. */
export const attemptImmediateLineFx = Effect.fn("attemptImmediateLineFx")(function* ({
	item,
	candidates,
	origin,
	runtime,
	randomSeed,
}: attemptImmediateLineFx.Props) {
	const unchangedFn = (type: "unavailable" | "block"): attemptImmediateLineFx.Result => ({
		type,
		runtime,
		facts: [],
	});
	return yield* Effect.gen(function* () {
		const selected = yield* selectReadyLineFx({
			item,
			candidates,
			origin,
			runtime,
			randomSeed,
		});
		if (selected === undefined) return unchangedFn("unavailable");
		const { line, executionUid, input } = selected;
		const resolved =
			line.outcome === undefined
				? undefined
				: yield* resolveOutcomeTableFx({
						definitions: item.item,
						ownerItemId: item.id,
						lineUid: line.uid,
						origin,
						contextRuntime: runtime,
						outcome: line.outcome,
					});
		const paid = yield* applyImmediateLineInputsFx({
			input,
			ownerItemId: item.id,
			executionUid,
			runtime,
		});
		if (resolved === undefined)
			return {
				type: paid.runtime === runtime ? "noop" : "success",
				...paid,
			} satisfies attemptImmediateLineFx.Result;
		const applied = yield* applyOutcomeTableFx({
			outcome: resolved,
			runtime: paid.runtime,
		});
		if (applied.type === "block") return unchangedFn("block");
		return {
			type: applied.runtime === runtime ? "noop" : "success",
			runtime: applied.runtime,
			facts: [
				...paid.facts,
				...(applied.effects.length === 0
					? []
					: [
							{
								type: "outcome:applied" as const,
								originItemId: item.id,
								effects: applied.effects,
							},
						]),
			],
		} satisfies attemptImmediateLineFx.Result;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
		Random.withSeed(randomSeed),
		Effect.catchTags({
			InputRunPlanInvalidError: () => Effect.succeed(unchangedFn("block")),
			JobOwnerBusyError: () => Effect.succeed(unchangedFn("block")),
		}),
	);
});
