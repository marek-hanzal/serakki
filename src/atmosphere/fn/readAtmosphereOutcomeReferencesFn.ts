import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { isMatching, match, P } from "ts-pattern";

/** Exact Item/Space Line leaves; an unbound Line still owns a guarded authored reference. */
export const readAtmosphereOutcomeReferencesFn = (config: GameConfig, atmosphereUid: string) => {
	const owners = [
		...[
			...config.itemById.values(),
		].map((owner) => ({
			ownerKind: "item" as const,
			owner,
		})),
		...config.spaces.map((owner) => ({
			ownerKind: "space" as const,
			owner,
		})),
	];
	return owners.flatMap(({ ownerKind, owner }) => {
		const lines = match(owner)
			.with(
				{
					production: {
						lines: P.select(),
					},
				},
				(productions) => [
					...owner.lines,
					...productions.map(({ line }) => line),
				],
			)
			.otherwise(() => owner.lines);
		return lines.flatMap((line) =>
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
