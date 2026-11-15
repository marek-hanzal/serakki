import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { DropItemTestUids as U, configInput, run } from "../support/dropItemFixture";

const portalConfig = GameConfigSchema.parse({
	...configInput,
	counters: [],
	meta: {
		...configInput.meta,
		id: "game:portal-drop",
	},
	items: {
		...configInput.items,
		[U.water]: {
			...configInput.items[U.water],
			interactions: [
				{
					uid: 301,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.portal,
					},
					dragged: {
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
												type: "remove",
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
		[U.portal]: {
			...configInput.items[U.stone],
			...timeConditions({
				daytime: 1021,
				daytimeRuleSet: 1022,
				nighttime: 1023,
				nighttimeRuleSet: 1024,
			}),
			uid: U.portal,
			title: "Portal",
			description: "Portal",
			interactions: [
				{
					uid: 302,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.stone,
					},
					dragged: {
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
												type: "remove",
											},
										],
									},
								],
							},
						],
					},
				},
			],

			production: {
				lines: [
					{
						uid: 303,
						title: "Travel",
						description: "Travel",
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
													type: "space",
													space: {
														type: "space",
														spaceUid: U.missingRoom,
													},
												},
											],
										},
									],
								},
							],
						},
						runtimeMs: 0,
						ui: "default",
					},
				],
			},
		},
	},
	groups: [],
});

const dropOntoFx = Effect.fn("dropOntoFx")(function* ({
	sourceId,
	targetId,
}: {
	readonly sourceId: RuntimeIdSchema.Type;
	readonly targetId: RuntimeIdSchema.Type;
}) {
	const runtime = yield* readRuntimeFx();
	const source = runtime.items.find((item) => item.id === sourceId);
	const target = runtime.items.find((item) => item.id === targetId);
	if (
		source === undefined ||
		target === undefined ||
		!("position" in source.location) ||
		!("position" in target.location)
	) {
		return yield* Effect.die(new Error("Portal drop test actor is missing from the grid."));
	}
	return yield* dropItemFx({
		kind: "exact",
		source: {
			itemId: source.id,
			revision: source.revision,
			location: source.location,
		},
		target: {
			kind: "slot",
			location: target.location,
			occupant: {
				itemId: target.id,
				revision: target.revision,
			},
		},
	});
});

// A destination outcome must not hijack the occupied target's ordinary drop semantics.
it.each([
	{
		itemUid: U.water,
		title: "water",
		kind: DropItemResultKind.Interaction,
	},
	{
		itemUid: U.stone,
		title: "stone",
		kind: DropItemResultKind.Swap,
	},
])(
	"uses ordinary $kind when dropping $title onto a Space-producing owner",
	async ({ itemUid, kind }) => {
		const result = await run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const target = yield* spawnItemFx({
					itemUid: U.portal,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const outcome = yield* dropOntoFx({
					sourceId: source.id,
					targetId: target.id,
				});
				return {
					outcome,
					runtime: yield* readRuntimeFx(),
				};
			}),
			portalConfig,
		);
		expect(result.outcome.kind).toBe(kind);
		expect(result.runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: U.home,
				spaces: result.runtime.spaces,
			}),
		);
		expect(
			result.runtime.items.every(
				(item) =>
					item.location.space ===
					readSpaceInstanceIdFn({
						spaceUid: U.home,
						spaces: result.runtime.spaces,
					}),
			),
		).toBe(true);
	},
);
