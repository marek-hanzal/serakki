import { CheatModeFx } from "~/game-runtime/context/CheatModeFx";
import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";

const itemFn = (uid: string) => ({
	ui: "detail",
	trigger: "open",
	...timeConditions,
	uid,
	title: uid,
	description: uid,
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${uid}`,
	},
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
					shadowCapacity: 1,
					phases: [],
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
			defaultSpaceSize: {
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
				...timeConditions,
				...itemFn("warehouse"),
				interactions: [
					{
						uid: "interaction:3e2849d9c223f23d23cf083d",
						on: "receive" as const,
						selector: {
							type: "any",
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
							uid: "enter",
							title: "Enter",
							description: "Enter",
							input: [],
							outcome: {
								type: "roll-set",
								sets: [
									{
										type: "roll",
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
			upgrade: {
				...timeConditions,
				...itemFn("upgrade"),
				interactions: [
					{
						uid: "interaction:82f1b99b32b4adbe37b2ef2a",
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: "warehouse",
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
						receiver: {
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
													type: "replace",
													itemUid: "warehouse",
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
	});

export const enterInventoryFx = (ownerItemId: string) =>
	Effect.gen(function* () {
		yield* startActionLineFx({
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
		}).pipe(Effect.provideService(CheatModeFx, Effect.succeed(true)));
		return yield* readRuntimeFx();
	});
