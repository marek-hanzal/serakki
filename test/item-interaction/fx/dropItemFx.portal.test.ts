import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { configInput, run } from "../support/dropItemFixture";

const board = (x: number, y: number, space: string) =>
	({
		scope: "board",
		space,
		position: {
			x,
			y,
		},
	}) as const;

const portalConfig = GameConfigSchema.parse({
	...configInput,
	meta: {
		...configInput.meta,
		id: "game:portal-drop",
	},
	items: {
		...configInput.items,
		water: {
			...constantConditions,
			...configInput.items.water,
			interactions: [
				{
					uid: "interaction:0f21604a7703c7654e8dd9fd",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "portal",
					},
					dragged: [
						{
							lineUid: "interaction-line:0f21604a7703c7654e8dd9fd:dragged",
							weight: 1,
						},
					],
				},
			],
			lines: [
				{
					uid: "interaction-line:0f21604a7703c7654e8dd9fd:dragged",
					title: "dragged Apply/Receive",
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
		portal: {
			...constantConditions,
			...configInput.items.stone,
			uid: "portal",
			title: "Portal",
			description: "Portal",
			interactions: [
				{
					uid: "interaction:0e75e83eaf3629c34ae65138",
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: "stone",
					},
					dragged: [
						{
							lineUid: "interaction-line:0e75e83eaf3629c34ae65138:dragged",
							weight: 1,
						},
					],
				},
			],
			lines: [
				...[
					{
						...constantLineConditions,
						uid: "travel",
						title: "Travel",
						description: "Travel",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									...constantOutcomeConditions,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "space",
													space: {
														type: "space",
														spaceUid: "room-7",
													},
													...constantOutcomeConditions,
												},
											],
										},
									],
								},
							],
						},
					},
				],
				{
					uid: "interaction-line:0e75e83eaf3629c34ae65138:dragged",
					title: "dragged Apply/Receive",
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
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "travel",
						lineUid: "travel",
						runtimeMs: 0,
						default: true,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
	},
});

const dropOntoFx = Effect.fn("dropOntoFx")(function* ({
	sourceId,
	targetId,
}: {
	readonly sourceId: string;
	readonly targetId: string;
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
		itemId: "water",
		kind: DropItemResultKind.Interaction,
	},
	{
		itemId: "stone",
		kind: DropItemResultKind.Swap,
	},
])(
	"uses ordinary $kind when dropping $itemId onto a Space-producing owner",
	async ({ itemId, kind }) => {
		const result = await run(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "source",
					itemUid: itemId,
					location: board(
						0,
						0,
						readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
					),
				});
				const target = yield* spawnItemFx({
					id: "destination",
					itemUid: "portal",
					location: board(
						1,
						0,
						readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
					),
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
				spaceUid: "home",
			}),
		);
		expect(
			result.runtime.items.every(
				(item) =>
					item.location.scope !== "board" ||
					item.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
			),
		).toBe(true);
	},
);
