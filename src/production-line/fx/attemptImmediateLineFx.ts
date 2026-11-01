import { Effect, Random } from "effect";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import { selectImmediateLineFx } from "./selectImmediateLineFx";
import { applyImmediateLineInputsFx } from "~/production-input/fx/applyImmediateLineInputsFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";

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
		const selected = yield* selectImmediateLineFx({
			definitions: item.item,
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
			lines: [
				{
					input,
					ownerItemId: item.id,
					executionUid,
				},
			],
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
