import { match } from "ts-pattern";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";

/** Summarizes the participant's actual Outcome plan. */
export const readInteractionActionSummaryFn = (
	action: ProductionDraft.InteractionBranch | undefined,
): string =>
	match(action)
		.with(undefined, () => "Not configured")
		.with(
			{
				type: "sequence",
			},
			({ outcome }) => (outcome.length === 1 ? "1 Outcome" : `${outcome.length} Outcomes`),
		)
		.with(
			{
				type: "roll",
			},
			({ roll }) => (roll.length === 1 ? "1 Roll" : `${roll.length} Rolls`),
		)
		.with(
			{
				type: "roll-set",
			},
			({ sets }) => (sets.length === 1 ? "1 Weighted set" : `${sets.length} Weighted sets`),
		)
		.exhaustive();
