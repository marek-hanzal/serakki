import { isMatching } from "ts-pattern";
import { readItemOutcomeEntriesFn } from "~/game-config-validation/fn/readItemOutcomeEntriesFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";

/** Exact Item Outcome leaves with guarded Atmosphere references. */
export const readAtmosphereOutcomeReferencesFn = (
	config: GameConfig,
	atmosphereUid: IdSchema.Type,
) => {
	const owners = [
		...[
			...config.itemById.values(),
		].map((owner) => ({
			ownerKind: "item" as const,
			owner,
			entries: readItemOutcomeEntriesFn({
				item: owner,
				itemUid: owner.uid,
			}),
		})),
	];
	return owners.flatMap(({ ownerKind, owner, entries }) => {
		return entries.flatMap(({ line, outcome: plan, path }) =>
			readOutcomeSetsFn(plan).flatMap((set, setIndex) =>
				readOutcomeRollsFn(set).flatMap((roll, rollIndex) =>
					roll.outcome.flatMap((outcome, outcomeIndex) =>
						isMatching(
							{
								type: "atmosphere",
								atmosphereUid,
							},
							outcome,
						)
							? [
									{
										ownerKind,
										ownerUid: owner.uid,
										ownerTitle: owner.title,
										lineUid: line?.uid,
										lineTitle: line?.title,
										path,
										setIndex: plan.type === "roll-set" ? setIndex : undefined,
										rollIndex: set.type === "roll" ? rollIndex : undefined,
										outcomeIndex,
									},
								]
							: [],
					),
				),
			),
		);
	});
};
