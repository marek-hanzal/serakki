import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { MergeRuntimeFx } from "~/item-merge/context/MergeRuntimeFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import {
	configFn,
	dropFn,
	applyFx,
	spawnFx,
	replaceRule,
	tableFn,
} from "./PositionedItemMerge.test/fixture";

it("replays nested Move merge randomness against two fresh participants across rolled-back retries", () => {
	const config = configFn(
		[
			{
				target: replaceRule.target,
				action: "use",
				effect: "remove",
				outcome: tableFn([
					{
						...dropFn(),
						position: undefined,
						itemUid: "blocker",
					},
					{
						type: "move",
						distance: "close",
						...constantOutcomeConditions,
					},
				]),
			},
			{
				...replaceRule,
				target: {
					type: "item",
					itemUid: "blocker",
				},
				action: "use",
				outcome: OutcomeTableSchema.parse(
					[
						{
							type: "space",
							spaceUid: "room-7",
						},
						{
							type: "space",
							spaceUid: "room-8",
						},
						{
							type: "space",
							spaceUid: "room-9",
						},
					].map((space) => ({
						weight: 1,
						...constantOutcomeConditions,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "space",
										space,
										...constantOutcomeConditions,
									},
								],
							},
						],
					})),
				),
			},
		],
		2,
	);
	for (const uid of [
		"room-7",
		"room-8",
		"room-9",
	])
		if (!config.spaces.some((space) => space.uid === uid))
			config.spaces.push({
				...config.spaces[0]!,
				uid,
				title: uid,
			});
	const observations: string[][] = [];
	const identities = new Set<string>();
	let entropy = 0;
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const merge = yield* MergeRuntimeFx;
			for (let attempt = 0; attempt < 8; attempt += 1) {
				const spaces: string[] = [];
				const rejection = yield* applyFx([
					dropFn(),
					{
						...dropFn(3),
						position: undefined,
					},
				]).pipe(
					Effect.provideService(MergeRuntimeFx, {
						applyFx: (props) =>
							Effect.gen(function* () {
								identities.add(props.source.id);
								const result = yield* merge.applyFx(props);
								spaces.push(result.runtime.currentSpace);
								return result;
							}),
					}),
					Random.withSeed("placement-retry"),
					Effect.result,
				);
				expect(rejection).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "PlacementUnavailableError",
					},
				});
				expect(yield* store.read).toBe(before);
				observations.push(spaces);
			}
		}).pipe(
			useGameFx({
				config,
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `fresh-${entropy++}`),
			),
		),
	);
	expect(identities.size).toBe(8);
	expect(observations[0]).toHaveLength(2);
	for (const spaces of observations) expect(spaces).toEqual(observations[0]);
});
