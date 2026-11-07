import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
import { isItemProductionAdmissionOpenFn } from "~/production-job/fn/isItemProductionAdmissionOpenFn";
import { isLineInputClosedFn } from "~/production-job/fn/isLineInputClosedFn";

import { readLineInputAutofillSourcesFn } from "~/production-input/fn/readLineInputAutofillSourcesFn";
import { readLineInputAutofillStockFn } from "~/production-input/fn/readLineInputAutofillStockFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { JobSchema } from "~/production-job/schema/JobSchema";
import { readLineInputDeliveryClaimsFn } from "~/production-delivery/fn/readLineInputDeliveryClaimsFn";
import { planLineInputAutofillFx } from "~/production-input/fx/planLineInputAutofillFx";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import { resolveLineInputsFx } from "~/production-input/fx/resolveLineInputsFx";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

export namespace readItemLineInputsFx {
	export interface Props {
		readonly ownerItemId?: IdSchema.Type;
		readonly ownerItemUid?: IdSchema.Type;
		readonly line: Pick<ItemLineUse, "uid" | "lineUid" | "input">;
		readonly runtime: RuntimeSchema.Type;
	}

	export interface MaterialInput {
		readonly type: "materials";
		readonly inputIndex: number;
		readonly selector: SelectorSchema.Type;
		readonly distance: MaterialSchema.Type["query"]["distance"];
		readonly quantity: MaterialSchema.Type["quantity"];
		readonly filled: number;
		readonly available: boolean;
		/** Obtainable stock plus this slot's incoming deliveries, excluding already filled material. */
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

	export interface CounterInput {
		readonly type: "counter";
		readonly inputIndex: number;
		readonly counterOwnerItemUid?: IdSchema.Type;
		readonly counterUid: IdSchema.Type;
		readonly cost: number;
		readonly available?: number;
		readonly ready: boolean;
		readonly paid: boolean;
	}

	export type Input = MaterialInput | CounterInput;
}

type InputClock = NonNullable<readItemLineInputsFx.MaterialInput["clock"]>;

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

const readStoredMaterialInputFx = Effect.fnUntraced(function* ({
	ownerItemId,
	executionUid,
	inputIndex,
	job,
	includeBuffered,
	runtime,
}: {
	readonly ownerItemId: IdSchema.Type | undefined;
	readonly executionUid: IdSchema.Type;
	readonly inputIndex: number;
	readonly job: JobSchema.Type | undefined;
	readonly includeBuffered: boolean;
	readonly runtime: RuntimeSchema.Type;
}) {
	let filled = 0;
	let committed = false;
	let buffered = 0;
	let clock: readItemLineInputsFx.MaterialInput["clock"];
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
				!includeBuffered ||
				location.ownerItemId !== ownerItemId ||
				location.executionUid !== executionUid ||
				location.inputIndex !== inputIndex
			)
				continue;
			filled += 1;
			buffered += 1;
		} else if (
			isMatching(
				{
					scope: "reserved",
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
		const candidate = match(item)
			.returnType<InputClock | undefined>()
			.with(
				{
					schedule: {
						remainingDurationMs: P.number.gt(0),
					},
					item: {
						lifetime: {
							durationMs: P.number,
						},
					},
				},
				({ schedule, item }) => ({
					kind: "expiry",
					remainingMs: schedule.remainingDurationMs,
					durationMs: item.lifetime.durationMs,
				}),
			)
			.with(
				{
					schedule: {
						remainingIntervalMs: P.number,
					},
					item: {
						interval: {
							intervalMs: P.number,
						},
					},
				},
				({ schedule, item }) => ({
					kind: "cycle",
					remainingMs: schedule.remainingIntervalMs,
					durationMs: item.interval.intervalMs,
				}),
			)
			.otherwise(() => undefined);
		if (candidate !== undefined) clock = selectMaterialClockFn(clock, candidate);
	}
	return {
		filled,
		committed,
		buffered,
		clock,
	};
});

/** Material owns delivery controls; Counter costs expose canonical start readiness or paid work. */
export const readItemLineInputsFx = Effect.fnUntraced(function* ({
	ownerItemId,
	ownerItemUid,
	line,
	runtime,
}: readItemLineInputsFx.Props) {
	const owner = runtime.items.find((item) => item.id === ownerItemId);
	const liveLine =
		owner === undefined
			? undefined
			: readItemLineUseFn({
					item: owner.item,
					executionUid: line.uid,
				});
	const currentLine =
		liveLine?.type === "production" && liveLine.lineUid === line.lineUid ? liveLine : undefined;
	const job = runtime.jobs.find(
		(candidate) => candidate.ownerItemId === ownerItemId && candidate.executionUid === line.uid,
	);
	const plan =
		owner?.location.scope === "board" && currentLine !== undefined
			? yield* planLineInputAutofillFx({
					ownerItemId: owner.id,
					executionUid: line.uid,
					runtime,
				})
			: undefined;

	const configuredInputs = (liveLine ?? line).input;
	const counterReadiness =
		job === undefined &&
		owner?.location.scope === "board" &&
		currentLine !== undefined &&
		configuredInputs.some(
			isMatching({
				type: "counter",
			}),
		)
			? yield* resolveLineInputsFx({
					inputs: configuredInputs,
					ownerItemId: owner.id,
					executionUid: line.uid,
					origin: owner.location,
					runtime,
				})
			: undefined;
	const inputs: readItemLineInputsFx.Input[] = [];
	let stock: readLineInputAutofillStockFn.Stock | undefined;
	for (const [inputIndex, input] of configuredInputs.entries()) {
		if (
			isMatching(
				{
					type: "counter",
				},
				input,
			)
		) {
			const resolution = match(counterReadiness?.[inputIndex]?.resolution)
				.with(
					{
						type: "counter",
					},
					(value) => value,
				)
				.otherwise(() => undefined);
			inputs.push({
				type: "counter",
				inputIndex,
				counterOwnerItemUid: match(input.target)
					.with(
						{
							type: "self",
						},
						() => owner?.item.uid ?? ownerItemUid,
					)
					.with(
						{
							type: "query",
						},
						({ itemUid }) => itemUid,
					)
					.exhaustive(),
				counterUid: input.counterUid,
				cost: input.cost,
				available: resolution?.available,
				ready: job !== undefined || resolution?.ready === true,
				paid: job !== undefined,
			});
			continue;
		}
		// A running Job proves Consume was paid; no consumed identity or timer survives start.
		const { filled, committed, buffered, clock } =
			job !== undefined && input.mode === "consume"
				? {
						filled: input.quantity,
						committed: true,
						buffered: 0,
						clock: undefined,
					}
				: yield* readStoredMaterialInputFx({
						ownerItemId,
						executionUid: line.uid,
						inputIndex,
						job,
						includeBuffered: currentLine !== undefined,
						runtime,
					});
		const material = plan?.materialByInputIndex.get(inputIndex);
		const incomingQuantity =
			material?.incomingClaimQuantity ??
			(ownerItemId === undefined
				? 0
				: readLineInputDeliveryClaimsFn({
						ownerItemId,
						executionUid: line.uid,
						inputIndex,
						runtime,
					}).length);
		if (material === undefined && owner?.location.scope === "board")
			stock ??= readLineInputAutofillStockFn({
				owner: {
					id: owner.id,
					location: owner.location,
				},
				runtime,
			});
		const sourceQuantity =
			material?.sourceQuantity ??
			(stock === undefined
				? 0
				: readLineInputAutofillSourcesFn({
						stock,
						query: input.query,
					}).length);
		const availableQuantity = sourceQuantity + incomingQuantity;

		inputs.push({
			type: "materials",
			inputIndex,
			selector: input.query.selector,
			distance: input.query.distance,
			quantity: input.quantity,
			filled,
			committed,
			canAutofill:
				filled + incomingQuantity < input.quantity &&
				!runtime.jobQueue.some(
					(request) =>
						request.ownerItemId === ownerItemId &&
						request.executionUid === line.uid &&
						request.materialSelected,
				) &&
				owner?.location.scope === "board" &&
				currentLine !== undefined &&
				isItemProductionAdmissionOpenFn(owner) &&
				!isLineInputClosedFn({
					ownerItemId: owner.id,
					executionUid: line.uid,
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
