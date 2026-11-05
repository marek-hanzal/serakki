import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import type { InputSchema as LineInputSchema } from "~/production-input/schema/InputSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";

const itemOutcome = {
	type: "item",
	subject: "item",
	itemUid: "",
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop",
	enable: "",
	disable: "",
} satisfies ItemOutcomeSchema.Type;

const drops: OutcomeSchema.Type[] = [];

const roll = {
	chance: 1,
	outcome: drops,
} satisfies ProductionDraft.Roll;

const query = {
	distance: "far",
	selector: {
		type: "item",
		itemUid: "",
	},
} satisfies QuerySchema.Type;

/** Defaults cloned by production-line controls when adding nested contracts. */
export const DraftDefaults = {
	inputs: {
		materials: {
			type: "materials",
			query,
			mode: "consume",
			quantity: 1,
		},
		counter: {
			type: "counter",
			target: {
				type: "self",
			},
			counterUid: "",
			cost: Number.NaN,
		},
	} satisfies Record<LineInputSchema.Type["type"], LineInputSchema.Type>,
	itemOutcome,
	roll,
	outcomeSet: {
		type: "sequence",
		weight: 1,
		enable: "",
		disable: "",
		outcome: [],
	} satisfies ProductionDraft.OutcomeSet,
} as const;
