import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import type { DirectOutcomeSequenceSchema } from "~/outcome/schema/DirectOutcomeSequenceSchema";

it("rejects dangling spawn targets on Save and protects remote target definitions from Force Delete", async () => {
	const source = structuredClone(studioTestPayload.config);
	const line = LineSchema.parse({
		uid: "spawn",
		title: "Spawn",
		input: [],
		outcome: {
			type: "roll-set",
			sets: [
				{
					type: "roll",
					weight: 1,
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "item",
									subject: "item",
									itemUid: "water",
									placement: "drop",
									quantity: {
										min: 2,
										max: 2,
									},
									target: {
										type: "space",
										spaceUid: source.spaces[0]!.uid,
										selector: {
											type: "item",
											itemUid: "receiver",
										},
									},
								},
							],
						},
					],
				},
			],
		},
	});
	const config = GameConfigSchema.parse({
		...source,
		items: {
			water: {
				...source.items.water,
				interval: [
					{
						uid: "interval",
						intervalMs: 100,
						lines: [
							line,
						].map((line) => ({
							...line,
							weight: 1,
						})),
					},
				],
			},
			receiver: {
				...source.items.water,
				uid: "receiver",
				title: "Receiver",
			},
		},
	});
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const saved = await Effect.runPromise(
		repository.createProjectFx({
			...studioTestPayload,
			config,
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	expect(
		readDeleteBlockersFn({
			config: saved.config,
			itemUid: "receiver",
		}),
	).toContainEqual(
		expect.objectContaining({
			forceDeletable: false,
		}),
	);
	await expect(
		Effect.runPromise(
			repository.deleteItemFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				itemUid: "receiver",
				force: true,
			}),
		),
	).rejects.toThrow();
	const invalid = structuredClone(config.items.water);
	const plan = readTimerLinesFn(invalid.interval?.[0])?.[0].outcome;
	if (plan === undefined) throw new Error("Missing timer Line Outcome");
	readOutcomeRollsFn(readOutcomeSetsFn(plan)[0]!)[0]!.outcome[0] = {
		type: "item",
		subject: "item",
		itemUid: "water",
		placement: "drop",
		quantity: {
			min: 2,
			max: 2,
		},
		target: {
			type: "space",
			spaceUid: source.spaces[0]!.uid,
			selector: {
				type: "item",
				itemUid: "missing",
			},
		},
	};
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				item: invalid,
			}),
		),
	).rejects.toThrow('"target","selector","itemUid"]');
	expect(await Effect.runPromise(repository.readProjectFx(saved.projectId))).toEqual(saved);
});

it("saves direct Dragged transport but rejects Target Self entering its own Inventory", async () => {
	const source = structuredClone(studioTestPayload.config);
	const transport: DirectOutcomeSequenceSchema.Type = {
		type: "sequence",
		outcome: [
			{
				type: "item",
				subject: "self",
				placement: "drop",
				destination: {
					type: "inventory",
					owner: "interaction-target",
					spaceUid: source.spaces[0].uid,
				},
			},
		],
	};
	const interaction = {
		uid: "transport",
		on: "apply",
		selector: {
			type: "item",
			itemUid: "receiver",
		},
		dragged: transport,
	} as const;
	const config = GameConfigSchema.parse({
		...source,
		items: {
			...source.items,
			water: {
				...source.items.water,
				interactions: [
					interaction,
				],
			},
			receiver: {
				...source.items.water,
				uid: "receiver",
				title: "Receiver",
			},
		},
	});
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const saved = await Effect.runPromise(
		repository.createProjectFx({
			...studioTestPayload,
			config,
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	expect(saved.config.itemById.get("water")?.interactions?.[0].dragged).toEqual(transport);
	await expect(
		Effect.runPromise(
			repository.upsertItemFx({
				projectId: saved.projectId,
				expectedRevision: saved.revision,
				item: {
					...config.items.water,
					interactions: [
						{
							...interaction,
							receiver: transport,
						},
					],
				},
			}),
		),
	).rejects.toThrow('"receiver","outcome",0,"destination","owner"');
	expect(await Effect.runPromise(repository.readProjectFx(saved.projectId))).toEqual(saved);
});
