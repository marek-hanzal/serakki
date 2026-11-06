import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { isMatching } from "ts-pattern";
import { readItemOutcomeEntriesFn } from "~/game-config-validation/fn/readItemOutcomeEntriesFn";
import { readSpaceOutcomeEntriesFn } from "~/space/fn/readSpaceOutcomeEntriesFn";

/** Exact Item and Space Outcome leaves with guarded Atmosphere references. */
export const readAtmosphereOutcomeReferencesFn = (config: GameConfig, atmosphereUid: string) => {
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
		...config.spaces.map((owner) => ({
			ownerKind: "space" as const,
			owner,
			entries: readSpaceOutcomeEntriesFn(owner),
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
