import type { z } from "zod";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import type { InputSchema as LineInputSchema } from "~/production-input/schema/InputSchema";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";

const itemOutcome = {
	type: "item",
	subject: "item",
	itemUid: 0,
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop",
} satisfies z.infer<typeof ItemOutcomeSchema>;

const drops: z.infer<typeof OutcomeSchema>[] = [];

const roll = {
	chance: 100,
	outcome: drops,
} satisfies ProductionDraft.Roll;

const query = {
	distance: "far",
	selector: {
		type: "item",
		itemUid: 0,
	},
} satisfies z.infer<typeof QuerySchema>;

/** Defaults cloned by production-line controls when adding nested contracts. */
export const DraftDefaults = {
	inputs: {
		materials: {
			type: "materials",
			query,
			quantity: 1,
		},
	} satisfies Record<z.infer<typeof LineInputSchema>["type"], z.infer<typeof LineInputSchema>>,
	itemOutcome,
	roll,
	outcomeSet: {
		type: "sequence",
		weight: 1,
		outcome: [],
	} satisfies ProductionDraft.OutcomeSet,
} as const;
