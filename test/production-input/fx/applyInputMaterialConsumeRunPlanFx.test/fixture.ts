import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { InputRun } from "~/production-input/type/InputRun";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export const createConsumeFixtureFn = () => {
	const sourceConfig = GameConfigSchema.parse({
		...inputRuntimeTestConfig,
		items: {
			...inputRuntimeTestConfig.items,
			water: {
				...constantConditions,
				...inputRuntimeTestConfig.items.water,
				lines: [
					{
						...constantLineConditions,
						uid: "line:water:idle",
						title: "Idle",
						input: [],
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:water:idle",
							lineUid: "line:water:idle",
							runtimeMs: 100,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
	});
	const config = prepareGameConfigFn(sourceConfig);
	const owner = {
		id: "owner",
		item: sourceConfig.items.workshop,
		location: sourceLocation(0),
		revision: "revision:owner",
	};
	const materials = [
		0,
		1,
		2,
	].map((index) => ({
		id: `material:${index}`,
		item: sourceConfig.items.water,
		location: {
			scope: "input" as const,
			ownerItemId: owner.id,
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:workshop:build",
			}),
			inputIndex: 0,
		},
		revision: `revision:material:${index}`,
	}));
	const unrelated = {
		id: "unrelated",
		item: sourceConfig.items.stone,
		location: sourceLocation(4),
		revision: "revision:unrelated",
	};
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
			unrelated,
		],
		jobs: [],
		jobQueue: [],
		defaultProductionByOwnerItemId: {
			"material:0": null,
			"material:1": null,
			"material:2": null,
			owner: "line:workshop:build",
		},
	} satisfies RuntimeSchema.Type;
	const job = {
		id: "job",
		ownerItemId: owner.id,
		lineUid: "line:workshop:build",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:workshop:build",
		}),
		durationMs: 1000,
		remainingMs: 1000,
	};
	const plan = {
		type: "materials",
		mode: "consume",
		quantity: 3,
		item: [
			{
				itemId: "material:2",
			},
			{
				itemId: "material:0",
			},
			{
				itemId: "material:1",
			},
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
		owner,
		materials,
		unrelated,
		job,
		plan,
	};
};
