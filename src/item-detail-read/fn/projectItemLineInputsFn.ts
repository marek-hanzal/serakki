import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import { match } from "ts-pattern";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import type { SelectorSchema } from "~/item-definition/schema/SelectorSchema";

export namespace projectItemLineInputsFn {
	export interface Props {
		readonly inputs: readonly InputSchema.Type[];
		readonly readiness?: readonly InputRun.Resolution["resolution"][];
		readonly paid: boolean;
		readonly ownerItemUid?: IdSchema.Type;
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

/** Projects one read's input facts; existing work proves payment without retaining a payment ledger. */
export const projectItemLineInputsFn = ({
	inputs,
	readiness,
	paid,
	ownerItemUid,
}: projectItemLineInputsFn.Props): readonly projectItemLineInputsFn.Input[] => {
	return inputs.map((input, inputIndex): projectItemLineInputsFn.Input => {
		const resolution = paid ? undefined : readiness?.[inputIndex];
		return match(input)
			.returnType<projectItemLineInputsFn.Input>()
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
					availableQuantity: match(resolution)
						.with(
							{
								type: "materials",
							},
							(resolution) => resolution.availableQuantity,
						)
						.otherwise(() => undefined),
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
					counterOwnerItemUid: ownerItemUid,
					counterUid: input.counterUid,
					cost: input.cost,
					available: match(resolution)
						.with(
							{
								type: "counter",
							},
							(resolution) => resolution.available,
						)
						.otherwise(() => undefined),
					ready: paid || resolution?.ready === true,
					paid,
				}),
			)
			.exhaustive();
	});
};
