import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { CheatModeFx } from "~/game-runtime/context/CheatModeFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { removeCheatItemFx } from "~/game-cheat/fx/removeCheatItemFx";
import { commitInteractionFx } from "~test/item-apply-receive/support/commitInteractionFx";

export const InventoryTestUids = {
	token: 11,
	warehouse: 12,
	upgrade: 13,
	home: 21,
	room: 22,
	room7: 23,
	initial: 24,
	uninitialized: 25,
	empty: 26,
	room9: 27,
	atmosphere: 31,
	hero: 41,
	tokenArtwork: 51,
	warehouseArtwork: 52,
	upgradeArtwork: 53,
	tokenMaterial: 61,
	warehouseMaterial: 62,
	upgradeMaterial: 63,
	enter: 101,
	receive: 201,
	upgradeApply: 202,
	tokenDaytime: 1001,
	warehouseDaytime: 1011,
	upgradeDaytime: 1021,
} as const;
const U = InventoryTestUids;
const itemFn = (uid: number, title: string, materialUid: number, daytime: number) => ({
	ui: "detail",
	trigger: "open",
	...timeConditions({
		daytime,
		daytimeRuleSet: daytime + 1,
		nighttime: daytime + 2,
		nighttimeRuleSet: daytime + 3,
	}),
	uid,
	title,
	description: title,
	artwork: {
		scale: 0.8,
		materialUid,
	},
});

export const inventoryTestConfigFn = () =>
	GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			createTestMaterial(U.tokenMaterial, U.tokenArtwork, "artwork:token"),
			createTestMaterial(U.warehouseMaterial, U.warehouseArtwork, "artwork:warehouse"),
			createTestMaterial(U.upgradeMaterial, U.upgradeArtwork, "artwork:upgrade"),
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: U.atmosphere,
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: U.hero,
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
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		spaces: [
			{
				atmosphereUid: U.atmosphere,
				uid: U.room,
				title: "Room",
				width: 2,
				height: 1,
				board: [
					{
						itemUid: U.token,
						x: 0,
						y: 0,
					},
				],
			},
			{
				uid: U.home,
				title: "home",
				width: 6,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.room7,
				title: "room-7",
				width: 6,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.initial,
				title: "initial",
				width: 6,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.uninitialized,
				title: "uninitialized",
				width: 6,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.empty,
				title: "empty",
				width: 6,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.room9,
				title: "room-9",
				width: 6,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
		],
		items: {
			[U.token]: itemFn(U.token, "token", U.tokenMaterial, U.tokenDaytime),
			[U.warehouse]: {
				...itemFn(U.warehouse, "warehouse", U.warehouseMaterial, U.warehouseDaytime),
				interactions: [
					{
						uid: U.receive,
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
															spaceUid: U.room,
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
							uid: U.enter,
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
															spaceUid: U.room,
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
			[U.upgrade]: {
				...itemFn(U.upgrade, "upgrade", U.upgradeMaterial, U.upgradeDaytime),
				interactions: [
					{
						uid: U.upgradeApply,
						on: "apply" as const,
						selector: {
							type: "item",
							itemUid: U.warehouse,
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
													itemUid: U.warehouse,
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
	items: readonly {
		id: number;
		revision: number;
		itemUid: number;
		x: number;
	}[] = [
		{
			id: 2,
			revision: 3,
			itemUid: U.warehouse,
			x: 0,
		},
		{
			id: 4,
			revision: 5,
			itemUid: U.warehouse,
			x: 1,
		},
		{
			id: 6,
			revision: 7,
			itemUid: U.token,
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
		currentSpace: 1,
		spaces: [
			{
				id: 1,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
		],
		items: items.map(({ id, revision, itemUid, x }) => ({
			id,
			revision,
			itemUid,
			location: {
				space: 1,
				position: {
					x,
					y: 0,
				},
			},
		})),
		jobs: [],
	});

/** Only initial synthetic restore receipts; real continuation captures RuntimeStoreFx.readCheckpoint. */
export const inventoryCheckpointFn = (state: StateSchema.Type = inventoryStateFn()) =>
	CheckpointSchema.parse({
		sequence: 0,
		identityCursor: Math.max(
			0,
			...state.spaces.map(({ id }) => id),
			...state.items.flatMap(({ id, revision, itemHoldId }) => [
				id,
				revision,
				itemHoldId ?? 0,
			]),
			...state.jobs.map(({ id }) => id),
		),
		random: [
			1,
			2,
			3,
			4,
		],
		state,
	});

export const enterInventoryFx = (ownerItemId: RuntimeIdSchema.Type) =>
	Effect.gen(function* () {
		yield* startActionLineFx({
			ownerItemId,
		});
		yield* advanceRuntimeElapsedFx({
			elapsedMs: SimulationStepMs,
		});
		return yield* readRuntimeFx();
	});

export const applyReceiveInventoryItemsFx = commitInteractionFx;

export const removeInventoryItemFx = (itemId: RuntimeIdSchema.Type) =>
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
