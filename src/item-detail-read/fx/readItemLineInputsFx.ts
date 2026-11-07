import { Effect } from "effect";
import { match } from "ts-pattern";
import { readItemLineUseFn } from "~/item-definition/fn/readItemLineUseFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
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
		readonly availableQuantity?: number;
		readonly ready?: boolean;
		readonly paid: boolean;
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

/** A Job proves payment; otherwise the shared resolver reads one disjoint Board cohort. */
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
	const paid = runtime.jobs.some(
		(job) => job.ownerItemId === ownerItemId && job.executionUid === line.uid,
	);
	const configuredInputs = (liveLine ?? line).input;
	const readiness =
		!paid && owner !== undefined && currentLine !== undefined
			? yield* resolveLineInputsFx({
					inputs: configuredInputs,
					ownerItemId: owner.id,
					executionUid: line.uid,
					origin: owner.location,
					subject: owner,
					runtime,
				})
			: undefined;
	return configuredInputs.map((input, inputIndex): readItemLineInputsFx.Input => {
		const resolution = readiness?.[inputIndex]?.resolution;
		return match(input)
			.returnType<readItemLineInputsFx.Input>()
			.with(
				{
					type: "materials",
				},
				(input) => ({
					type: "materials",
					inputIndex,
					selector: input.query.selector,
					distance: input.query.distance,
					quantity: input.quantity,
					availableQuantity:
						resolution?.type === "materials" ? resolution.availableQuantity : undefined,
					ready: paid ? true : resolution?.ready,
					paid,
				}),
			)
			.with(
				{
					type: "counter",
				},
				(input) => ({
					type: "counter",
					inputIndex,
					counterOwnerItemUid:
						input.target.type === "self"
							? (owner?.item.uid ?? ownerItemUid)
							: input.target.itemUid,
					counterUid: input.counterUid,
					cost: input.cost,
					available: resolution?.type === "counter" ? resolution.available : undefined,
					ready: paid || resolution?.ready === true,
					paid,
				}),
			)
			.exhaustive();
	});
});
