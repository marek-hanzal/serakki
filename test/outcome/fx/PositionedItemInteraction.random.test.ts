import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { draggedOutcomeBindingFn } from "./PositionedItemInteraction.test/fixture";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { InteractionRuntimeFx } from "~/item-apply-receive/context/InteractionRuntimeFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import {
	configFn,
	dropFn,
	applyFx,
	spawnFx,
	replaceRule,
	tableFn,
} from "./PositionedItemInteraction.test/fixture";

it("replays nested Move interaction randomness against two fresh participants across rolled-back retries", () => {
	const config = configFn(
		[
			{
				rule: {
					uid: "interaction:aa4b34fdd0c037cbbbed43c1",
					on: "apply" as const,
					selector: replaceRule.rule.selector,
					dragged: [
						{
							lineUid: "interaction-line:aa4b34fdd0c037cbbbed43c1:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:aa4b34fdd0c037cbbbed43c1:target",
							weight: 1,
						},
					],
				},
				lines: [
					{
						uid: "interaction-line:aa4b34fdd0c037cbbbed43c1:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: OutcomeTableSchema.parse({
							type: "roll-set",
							sets: readOutcomeSetsFn(
								tableFn([
									{
										...dropFn(),
										position: undefined,
										itemUid: "blocker",
									},
									{
										type: "move",
										...constantOutcomeConditions,
									},
								]),
							).map((set) => ({
								type: "roll",
								weight: 1,
								...constantOutcomeConditions,
								roll: [
									...readOutcomeRollsFn(set),
									{
										chance: 1 as const,
										outcome: [
											{
												type: "item",
												subject: "self",
												placement: "drop",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							})),
						}),
					},
					{
						uid: "interaction-line:aa4b34fdd0c037cbbbed43c1:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "remove",
													enable: "condition:always",
													disable: "condition:never",
												},
											],
										},
									],
								},
							],
						},
					},
				],
			},
			draggedOutcomeBindingFn(
				OutcomeTableSchema.parse({
					type: "roll-set",
					sets: [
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
						type: "roll",
						weight: 1,
						...constantOutcomeConditions,
						roll: [
							{
								chance: 1,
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
				}),
				{
					type: "item",
					itemUid: "blocker",
				},
			),
		],
		2,
	);
	const [initial, nested, ...remaining] = config.items.source.interactions ?? [];
	if (initial === undefined || nested === undefined) throw new Error("Missing nested contacts.");
	config.items.target.interactions = [
		{
			...initial,
			on: "receive",
			selector: {
				type: "item",
				itemUid: "source",
			},
		},
	];
	const lineUids = new Set(
		[
			...(initial.dragged ?? []),
			...(initial.receiver ?? []),
		].map(({ lineUid }) => lineUid),
	);
	config.items.target.lines = config.items.source.lines.filter(({ uid }) => lineUids.has(uid));
	config.items.source.lines = config.items.source.lines.filter(({ uid }) => !lineUids.has(uid));
	config.items.source.interactions = [
		nested,
		...remaining,
	];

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
			const interaction = yield* InteractionRuntimeFx;
			for (let attempt = 0; attempt < 8; attempt += 1) {
				const spaces: string[] = [];
				const rejection = yield* applyFx([
					dropFn(),
					{
						...dropFn(3),
						position: undefined,
					},
				]).pipe(
					Effect.provideService(InteractionRuntimeFx, {
						applyFx: (props) =>
							Effect.gen(function* () {
								identities.add(props.source.id);
								const result = yield* interaction.applyFx(props);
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
