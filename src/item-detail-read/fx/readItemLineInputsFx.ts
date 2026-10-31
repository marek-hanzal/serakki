import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";
import { resolveLineRunFx } from "~/production-line/fx/resolveLineRunFx";
import { isItemProductionAdmissionOpenFn } from "~/production-line/fn/isItemProductionAdmissionOpenFn";
import { isLineInputClosedFn } from "~/production-line/fn/isLineInputClosedFn";
import { resolveItemLifetimeEnabledFx } from "~/item-schedule/fx/resolveItemLifetimeEnabledFx";

import { readLineInputAutofillSourcesFn } from "~/production-input/fn/readLineInputAutofillSourcesFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readLineInputDeliveryClaimsFn } from "~/production-delivery/fn/readLineInputDeliveryClaimsFn";
import { planLineInputAutofillFx } from "~/production-input/fx/planLineInputAutofillFx";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";

export namespace readItemLineInputsFx {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly line: LineSchema.Type;
		readonly runtime: RuntimeSchema.Type;
	}

	export interface Input {
		readonly type: "materials" | "units";
		readonly inputIndex: number;
		readonly itemUid: IdSchema.Type;
		readonly distance: MaterialSchema.Type["query"]["distance"];
		readonly quantity: MaterialSchema.Type["quantity"];
		readonly filled: number;
		readonly available: boolean;
		/** For materials, obtainable stock plus this slot's incoming deliveries, excluding already filled material. For units, the selected target's remaining units. */
		readonly availableQuantity: number;
		readonly committed: boolean;
		readonly canWithdraw: boolean;
		readonly canAutofill: boolean;
		/** Earliest running expiry, or the next active interval cycle. */
		readonly clock?: {
			readonly kind: "expiry" | "cycle";
			readonly remainingMs: number;
			readonly durationMs: number;
		};
	}
}

type InputClock = NonNullable<readItemLineInputsFx.Input["clock"]>;

const selectMaterialClockFn = (
	current: InputClock | undefined,
	candidate: InputClock,
): InputClock => {
	if (current === undefined) return candidate;
	if (candidate.kind === "expiry" && current.kind === "cycle") return candidate;
	if (candidate.kind === current.kind && candidate.remainingMs < current.remainingMs)
		return candidate;
	return current;
};

const readStoredMaterialInputFx = Effect.fn("readItemLineInputsFx.readStoredMaterialInputFx")(
	function* ({
		ownerItemId,
		lineUid,
		inputIndex,
		job,
		runtime,
	}: {
		readonly ownerItemId: IdSchema.Type | undefined;
		readonly lineUid: IdSchema.Type;
		readonly inputIndex: number;
		readonly job: JobSchema.Type | undefined;
		readonly runtime: RuntimeSchema.Type;
	}) {
		let filled = 0;
		let committed = false;
		let buffered = 0;
		let clock: readItemLineInputsFx.Input["clock"];
		for (const item of runtime.items) {
			const location = item.location;
			if (
				isMatching(
					{
						scope: "input",
					},
					location,
				)
			) {
				if (
					location.ownerItemId !== ownerItemId ||
					location.lineUid !== lineUid ||
					location.inputIndex !== inputIndex
				)
					continue;
				filled += 1;
				buffered += 1;
			} else if (
				isMatching(
					{
						scope: P.union("job", "reserved"),
					},
					location,
				)
			) {
				if (
					job === undefined ||
					location.jobId !== job.id ||
					location.inputIndex !== inputIndex
				)
					continue;
				filled += 1;
				committed = true;
			} else continue;
			const lifetimeActive =
				item.schedule?.remainingDurationMs !== undefined &&
				item.item.lifetime !== undefined &&
				(yield* resolveItemLifetimeEnabledFx({
					item,
					runtime,
				}));
			const intervalActive =
				item.schedule?.remainingIntervalMs !== undefined &&
				item.item.interval !== undefined &&
				item.schedule.remainingDurationMs !== 0;
			if (!lifetimeActive && !intervalActive) continue;
			const kind = lifetimeActive ? "expiry" : "cycle";
			const remaining = lifetimeActive
				? item.schedule?.remainingDurationMs
				: item.schedule?.remainingIntervalMs;
			const duration = lifetimeActive
				? item.item.lifetime?.durationMs
				: item.item.interval?.intervalMs;
			if (remaining === undefined || duration === undefined) continue;
			clock = selectMaterialClockFn(clock, {
				kind,
				remainingMs: remaining,
				durationMs: duration,
			});
		}
		return {
			filled,
			committed,
			buffered,
			clock,
		};
	},
);

/** Projects material ownership and in-place unit readiness without duplicating production admission. */
export const readItemLineInputsFx = Effect.fn("readItemLineInputsFx")(function* ({
	ownerItemId,
	line,
	runtime,
}: readItemLineInputsFx.Props) {
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	const liveLine = owner?.item.lines.find((candidate) => candidate.uid === line.uid);
	const plan =
		owner?.location.scope === "board" && liveLine !== undefined
			? yield* planLineInputAutofillFx({
					ownerItemId: owner.id,
					lineUid: line.uid,
					runtime,
				})
			: undefined;

	const job = runtime.jobs.find(
		(candidate) => candidate.ownerItemId === ownerItemId && candidate.lineUid === line.uid,
	);
	// Resolve the whole line so several inputs cannot claim the same remaining units.
	const unitReadiness =
		owner?.location.scope === "board" && liveLine?.input.some((input) => input.type === "units")
			? yield* resolveLineRunFx({
					ownerItemId: owner.id,
					lineUid: line.uid,
					runtime,
				})
			: undefined;
	const inputs: readItemLineInputsFx.Input[] = [];
	for (const [inputIndex, input] of (liveLine ?? line).input.entries()) {
		if (
			isMatching(
				{
					type: "units",
				},
				input,
			)
		) {
			// Active jobs have already paid their unit costs, even if that exhausted the payer.
			const committed = job !== undefined;
			const resolution = unitReadiness?.input[inputIndex]?.resolution;
			const available = resolution?.ready ?? false;
			const target = isMatching(
				{
					type: "units",
				},
				resolution,
			)
				? runtime.items.find((item) => item.id === resolution.targetItemId)
				: undefined;
			inputs.push({
				type: "units",
				inputIndex,
				itemUid: input.query.selector.itemUid,
				distance: input.query.distance,
				quantity: {
					min: 1,
					max: 1,
				},
				filled: available || committed ? 1 : 0,
				available,
				availableQuantity:
					target === undefined ? 0 : (readItemRemainingUnitsFn(target) ?? 0),
				committed,
				canWithdraw: false,
				canAutofill: false,
			});
			continue;
		}
		if (
			!isMatching(
				{
					type: "materials",
				},
				input,
			)
		)
			continue;
		const { filled, committed, buffered, clock } = yield* readStoredMaterialInputFx({
			ownerItemId,
			lineUid: line.uid,
			inputIndex,
			job,
			runtime,
		});
		const material = plan?.materialByInputIndex.get(inputIndex);
		const incomingQuantity =
			material?.incomingClaimQuantity ??
			(ownerItemId === undefined
				? 0
				: readLineInputDeliveryClaimsFn({
						ownerItemId,
						lineUid: line.uid,
						inputIndex,
						runtime,
					}).length);
		const sourceQuantity =
			material?.sourceQuantity ??
			(owner?.location.scope === "board"
				? readLineInputAutofillSourcesFn({
						owner: {
							...owner,
							location: owner.location,
						},
						runtime,
						query: input.query,
					}).length
				: 0);
		const availableQuantity = sourceQuantity + incomingQuantity;

		inputs.push({
			type: "materials",
			inputIndex,
			itemUid: input.query.selector.itemUid,
			distance: input.query.distance,
			quantity: input.quantity,
			filled,
			committed,
			canAutofill:
				(input.quantity.max === undefined ||
					filled + incomingQuantity < input.quantity.max) &&
				!runtime.jobQueue.some(
					(request) =>
						request.ownerItemId === ownerItemId &&
						request.lineUid === line.uid &&
						request.materialSelected,
				) &&
				owner?.location.scope === "board" &&
				liveLine !== undefined &&
				isItemProductionAdmissionOpenFn(owner) &&
				!isLineInputClosedFn({
					ownerItemId: owner.id,
					lineUid: line.uid,
					runtime,
				}) &&
				sourceQuantity > 0,
			canWithdraw: buffered > 0 && !committed && owner?.location.scope === "board",
			clock,
			availableQuantity,
			available:
				incomingQuantity > 0 ||
				(plan?.entry.some((entry) => entry.inputIndex === inputIndex) ?? false),
		});
	}
	return inputs;
});
