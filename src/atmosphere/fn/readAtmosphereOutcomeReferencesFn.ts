import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { isMatching } from "ts-pattern";
import { readItemLineEntriesFn } from "~/game-config-validation/fn/readItemLineEntriesFn";
import { readSpaceLineEntriesFn } from "~/space/fn/readSpaceLineEntriesFn";

/** Exact Item and Space Line leaves with guarded Atmosphere references. */
export const readAtmosphereOutcomeReferencesFn = (config: GameConfig, atmosphereUid: string) => {
	const owners = [
		...[
			...config.itemById.values(),
		].map((owner) => ({
			ownerKind: "item" as const,
			owner,
			lines: readItemLineEntriesFn({
				item: owner,
				itemUid: owner.uid,
			}),
		})),
		...config.spaces.map((owner) => ({
			ownerKind: "space" as const,
			owner,
			lines: readSpaceLineEntriesFn(owner),
		})),
	];
	return owners.flatMap(({ ownerKind, owner, lines }) => {
		return lines.flatMap(({ line }) =>
			readOutcomeSetsFn(line.outcome).flatMap((set, setIndex) =>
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
										lineUid: line.uid,
										lineTitle: line.title,
										setIndex:
											line.outcome?.type === "roll-set"
												? setIndex
												: undefined,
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
