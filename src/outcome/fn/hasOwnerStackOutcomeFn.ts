import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ResolvedOutcomeRoll } from "~/outcome/type/ResolvedOutcomeRoll";

/** Terminal retirement must retain the exact mutable owner until its selected transform runs. */
export const hasOwnerStackOutcomeFn = ({
	ownerItemId,
	roll,
}: {
	readonly ownerItemId: IdSchema.Type;
	readonly roll: readonly ResolvedOutcomeRoll[];
}) =>
	roll.some((entry) =>
		entry.outcome.some(
			(outcome) =>
				(outcome.type === "stack" || outcome.type === "restore") &&
				outcome.ownerItemId === ownerItemId,
		),
	);
