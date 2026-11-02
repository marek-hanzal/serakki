import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { InputRun } from "~/production-input/type/InputRun";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export const createReserveFixtureFn = (quantity = 3, population = quantity + 2) => {
	const baseFn = (uid: string) => ({
		ui: "simple-production",
		trigger: "open",
		uid,
		progress: "default",
		title: uid,
		artwork: {
			scale: 0.8,
			materialUid: "artwork",
		},
	});
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			materials: [
				"artwork",
			].map((uid) => createTestMaterial(uid, uid)),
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
				id: "game:reserve",
				title: "Reserve",
				board: {
					width: 64,
					height: 64,
				},
			},
			start: {
				time: 720,
				currentSpaceUid: "home",
				initialSpaceUids: [
					"home",
				],
			},
			items: {
				owner: {
					...constantConditions,
					...baseFn("owner"),
					lines: [
						{
							...constantLineConditions,
							uid: "line:reserve",
							title: "Reserve",
							input: [
								{
									type: "materials",
									mode: "reserve",
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: "material",
										},
									},
									quantity: {
										min: quantity,
										max: quantity,
									},
								},
							],
						},
					],
					production: {
						maxQueueSize: 1,
						lines: [
							{
								uid: "line:reserve",
								lineUid: "line:reserve",
								runtimeMs: 1000,
								default: false,
								ui: "default",
								show: "condition:always",
								hide: "condition:never",
							},
						],
					},
				},
				material: {
					...constantConditions,
					...baseFn("material"),
					lines: [
						{
							...constantLineConditions,
							uid: "line:material",
							title: "Passive",
							input: [],
						},
					],
					production: {
						maxQueueSize: 1,
						lines: [
							{
								uid: "line:material",
								lineUid: "line:material",
								runtimeMs: 0,
								default: false,
								ui: "default",
								show: "condition:always",
								hide: "condition:never",
							},
						],
					},
				},
				filler: {
					...constantConditions,
					...baseFn("filler"),
					lines: [],
				},
			},
			spaces: [
				{
					uid: "home",
					title: "home",
					width: 64,
					height: 64,
					atmosphereUid: "atmosphere:default",
					board: [],
				},
			],
		}),
	);
	const itemFn = (id: string, uid: string, location: RuntimeItemSchema.Type["location"]) => {
		const item = config.itemById.get(uid);
		if (item === undefined) throw new Error(`Missing fixture item ${uid}`);
		return {
			id,
			item,
			location,
			revision: `revision:${id}`,
		} satisfies RuntimeItemSchema.Type;
	};
	const owner = itemFn("owner", "owner", {
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	});
	const materials = Array.from(
		{
			length: quantity,
		},
		(_, index) => ({
			...itemFn(`material:${index}`, "material", {
				scope: "input",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:reserve",
				}),
				inputIndex: 0,
			}),

			interactionSequence: 3,
		}),
	);
	const fillers = Array.from(
		{
			length: population - quantity - 1,
		},
		(_, index) =>
			itemFn(`filler:${index}`, "filler", {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: (index + 1) % 64,
					y: Math.floor((index + 1) / 64),
				},
			}),
	);
	const inputRuntime = {
		cheats: {
			enabled: false,
			everEnabled: false,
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
		items: [
			owner,
			...materials,
			...fillers,
		],
		jobs: [],
		jobQueue: [],
		defaultProductionByOwnerItemId: {
			"material:0": null,
		},
	} satisfies RuntimeSchema.Type;
	const job = {
		id: "job",
		ownerItemId: owner.id,
		lineUid: "line:reserve",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:reserve",
		}),
		durationMs: 1000,
		remainingMs: 1000,
	};
	const first = materials[0];
	if (first === undefined) throw new Error("Reserve fixture needs material.");
	const plan = {
		type: "materials",
		mode: "reserve",
		quantity,
		item: [
			{
				itemId: first.id,
			},
			...materials.slice(1).map((item) => ({
				itemId: item.id,
			})),
		],
	} satisfies InputRun.Plan;
	return {
		config,
		inputRuntime,
		runtime: {
			...inputRuntime,
			jobs: [
				job,
			],
		},
		job,
		materials,
		plan,
	};
};
