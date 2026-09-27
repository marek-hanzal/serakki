import { Effect } from "effect";
import { readItemRemainingUnitsFn } from "~/production-action/fn/readItemRemainingUnitsFn";
import { resolveLineRunFx } from "~/production-line/fx/resolveLineRunFx";
import { isItemProductionAdmissionOpenFn } from "~/production-line/fn/isItemProductionAdmissionOpenFn";
import { isLineInputClosedFn } from "~/production-line/fn/isLineInputClosedFn";
import { resolveItemScheduleEnabledFx } from "~/item-schedule/fx/resolveItemScheduleEnabledFx";

import { readLineInputAutofillSourcesFn } from "~/production-input/fn/readLineInputAutofillSourcesFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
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
		if (input.type === "units") {
			// Active jobs have already paid their unit costs, even if that exhausted the payer.
			const committed = job !== undefined;
			const resolution = unitReadiness?.input[inputIndex]?.resolution;
			const available = resolution?.ready ?? false;
			const target =
				resolution?.type === "units"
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
		if (input.type !== "materials") continue;
		let filled = 0;
		let committed = false;
		let buffered = 0;
		let clock: readItemLineInputsFx.Input["clock"];
		for (const item of runtime.items) {
			const location = item.location;
			if (
				location.scope === "input" &&
				location.ownerItemId === ownerItemId &&
				location.lineUid === line.uid &&
				location.inputIndex === inputIndex
			) {
				filled += 1;
				buffered += 1;
			} else if (
				(location.scope === "job" || location.scope === "reserved") &&
				job !== undefined &&
				location.jobId === job.id &&
				location.inputIndex === inputIndex
			) {
				filled += 1;
				committed = true;
			} else continue;
			const lifetimeActive =
				item.schedule?.remainingDurationMs !== undefined &&
				item.item.lifetime !== undefined &&
				(yield* resolveItemScheduleEnabledFx({
					item,
					runtime,
					kind: "lifetime",
				}));
			const intervalActive =
				item.schedule?.remainingIntervalMs !== undefined &&
				item.item.interval !== undefined &&
				(yield* resolveItemScheduleEnabledFx({
					item,
					runtime,
					kind: "interval",
				}));
			const kind = lifetimeActive ? "expiry" : "cycle";
			const remaining = lifetimeActive
				? item.schedule?.remainingDurationMs
				: item.schedule?.remainingIntervalMs;
			const duration = lifetimeActive
				? item.item.lifetime?.durationMs
				: item.item.interval?.intervalMs;
			if (
				(lifetimeActive || intervalActive) &&
				remaining !== undefined &&
				duration !== undefined
			) {
				if (
					clock === undefined ||
					(kind === "expiry" && clock.kind === "cycle") ||
					(kind === clock.kind && remaining < clock.remainingMs)
				) {
					clock = {
						kind,
						remainingMs: remaining,
						durationMs: duration,
					};
				}
			}
		}
		const incoming =
			ownerItemId === undefined
				? []
				: readLineInputDeliveryClaimsFn({
						ownerItemId,
						lineUid: line.uid,
						inputIndex,
						runtime,
					});
		const sources =
			owner?.location.scope === "board"
				? readLineInputAutofillSourcesFn({
						owner: {
							...owner,
							location: owner.location,
						},
						runtime,
						query: input.query,
					})
				: [];
		const availableQuantity = sources.length + incoming.length;

		inputs.push({
			type: "materials",
			inputIndex,
			itemUid: input.query.selector.itemUid,
			distance: input.query.distance,
			quantity: input.quantity,
			filled,
			committed,
			canAutofill:
				filled + incoming.length < input.quantity.max &&
				owner?.location.scope === "board" &&
				liveLine !== undefined &&
				isItemProductionAdmissionOpenFn(owner) &&
				!isLineInputClosedFn({
					ownerItemId: owner.id,
					lineUid: line.uid,
					runtime,
				}) &&
				sources.length > 0,
			canWithdraw: buffered > 0 && !committed && owner?.location.scope === "board",
			clock,
			availableQuantity,
			available:
				incoming.length > 0 ||
				(plan?.entry.some((entry) => entry.inputIndex === inputIndex) ?? false),
		});
	}
	return inputs;
});
