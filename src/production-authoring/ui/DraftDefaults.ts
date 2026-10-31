import type { RuleSchema } from "~/production-action/schema/RuleSchema";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import type { InputSchema as LineInputSchema } from "~/production-input/schema/InputSchema";
import type { RollSchema } from "~/outcome/schema/RollSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";

const itemOutcome = {
	type: "item",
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

const rolls = {
	guaranteed: {
		type: "guaranteed",
		outcome: drops,
	},
	chance: {
		type: "chance",
		chance: 0.5,
		outcome: drops,
	},
} satisfies Record<RollSchema.Type["type"], ProductionDraft.Roll>;

/** Exact variant keys let a rule control keep its allowed subset through draft creation. */
const rules: {
	[Type in RuleSchema.Type["type"]]: ProductionDraft.Rule<Type>;
} = {
	enable: {
		type: "enable",
		when: [],
	},
	disable: {
		type: "disable",
		when: [],
	},
};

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
			quantity: {
				min: 1,
				max: 1,
			},
		},
		units: {
			type: "units",
			units: {
				cost: 1,
				from: "target",
			},
			query: {
				distance: "close",
				selector: {
					type: "item",
					itemUid: "",
				},
			},
		},
	} satisfies Record<LineInputSchema.Type["type"], LineInputSchema.Type>,
	itemOutcome,
	rolls,
	rules,
	outcome: [
		{
			weight: 1,
			enable: "",
			disable: "",
			roll: [],
		},
	] satisfies ProductionDraft.OutcomeTable,
	conditionQuery: query,
} as const;
