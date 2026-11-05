import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";

const itemFn = (uid: string) => ({
	ui: "simple-production",
	trigger: "open",
	...constantConditions,
	uid,
	progress: "default",
	title: uid,
	description: uid,
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${uid}`,
	},
	lines: [],
});

export const inventoryTestConfigFn = () =>
	GameConfigSchema.parse({
		materials: [
			"token",
			"warehouse",
			"upgrade",
		].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
		atmospheres: [
			{
				lighting: {
					type: "off",
					maxBrightness: 0.9,
					shadowCapacity: 1,
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: "hero",
		},
		meta: {
			id: "inventory-test",
			title: "Inventory",
			board: {
				width: 6,
				height: 1,
			},
		},
		start: {
			time: 720,
			currentSpaceUid: "home",
			initialSpaceUids: [
				"home",
			],
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "room",
				title: "Room",
				width: 2,
				height: 1,
				board: [
					{
						itemUid: "token",
						x: 0,
						y: 0,
					},
				],
			},
			{
				uid: "home",
				title: "home",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-7",
				title: "room-7",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "initial",
				title: "initial",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "uninitialized",
				title: "uninitialized",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "empty",
				title: "empty",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-9",
				title: "room-9",
				width: 6,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
		items: {
			token: itemFn("token"),
			warehouse: {
				...constantConditions,
				...itemFn("warehouse"),
				interactions: [
					{
						uid: "interaction:3e2849d9c223f23d23cf083d",
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: [
							{
								lineUid: "interaction-line:3e2849d9c223f23d23cf083d:dragged",
								weight: 1,
							},
						],
					},
				],
				lines: [
					...[
						{
							...constantLineConditions,
							uid: "enter",
							title: "Enter",
							description: "Enter",
							input: [],
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
										...constantOutcomeConditions,
										roll: [
											{
												chance: 1,
												outcome: [
													{
														type: "space",
														space: {
															type: "inventory",
															spaceUid: "room",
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
						uid: "interaction-line:3e2849d9c223f23d23cf083d:dragged",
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
													type: "item",
													subject: "self",
													placement: "drop",
													destination: {
														...{
															type: "inventory",
															spaceUid: "room",
														},
														owner: "interaction-target",
													},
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
							uid: "enter",
							lineUid: "enter",
							runtimeMs: 0,
							default: true,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
			upgrade: {
				...constantConditions,
				...itemFn("upgrade"),
				interactions: [
					{
						uid: "interaction:82f1b99b32b4adbe37b2ef2a",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "warehouse",
						},
						dragged: [
							{
								lineUid: "interaction-line:82f1b99b32b4adbe37b2ef2a:dragged",
								weight: 1,
							},
						],
						receiver: [
							{
								lineUid: "interaction-line:82f1b99b32b4adbe37b2ef2a:target",
								weight: 1,
							},
						],
					},
				],
				lines: [
					{
						uid: "interaction-line:82f1b99b32b4adbe37b2ef2a:target",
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
													type: "replace",
													itemUid: "warehouse",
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
					{
						uid: "interaction-line:82f1b99b32b4adbe37b2ef2a:dragged",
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
		},
	});

export const inventoryStateFn = (
	items = [
		{
			id: "first",
			itemUid: "warehouse",
			x: 0,
		},
		{
			id: "second",
			itemUid: "warehouse",
			x: 1,
		},
		{
			id: "cargo",
			itemUid: "token",
			x: 2,
		},
	],
) =>
	StateSchema.parse({
		cheats: {
			enabled: true,
			everEnabled: true,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		},
		items: items.map(({ id, itemUid, x }) => ({
			id,
			itemUid,
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x,
					y: 0,
				},
			},
		})),
		jobs: [],
		jobQueue: [],
	});

export const enterInventoryFx = (ownerItemId: string) =>
	Effect.gen(function* () {
		yield* enqueueDefaultLineFx({
			ownerItemId,
		});
		yield* advanceRuntimeElapsedFx({
			elapsedMs: BackgroundSimulationWindowMs,
		});
		return yield* readRuntimeFx();
	});

export const applyReceiveInventoryItemsFx = (sourceItemId: string, targetItemId: string) =>
	Effect.gen(function* () {
		const runtime = yield* readRuntimeFx();
		const source = runtime.items.find((item) => item.id === sourceItemId)!;
		const target = runtime.items.find((item) => item.id === targetItemId)!;
		return yield* applyReceiveItemsFx({
			sourceItemId,
			targetItemId,
			sourceRevision: source.revision,
			targetRevision: target.revision,
		});
	});

export const removeInventoryItemFx = (itemId: string) =>
	Effect.gen(function* () {
		const runtime = yield* readRuntimeFx();
		const item = runtime.items.find((candidate) => candidate.id === itemId)!;
		yield* removeCheatItemFx({
			kind: "exact",
			item: {
				itemId: itemId,
				revision: item.revision,
			},
		});
		return yield* readRuntimeFx();
	});
