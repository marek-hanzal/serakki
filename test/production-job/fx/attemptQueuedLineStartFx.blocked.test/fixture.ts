import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { existsWhen } from "~test/production-job/support/lineTestRuntime";

export type Blocker = "missing-input" | "rule";

export const createBlockedQueueFixture = (blocker: Blocker) => {
	const base = createJobTestConfig(2);
	const forge = base.items.forge;
	const material = {
		type: "materials",
		query: {
			distance: "far" as const,
			selector: {
				type: "item",
				itemUid: "water",
			},
		},
		quantity: {
			min: 2,
			max: 2,
		},
		mode: "consume",
	};
	const localLogic = {
		ruleSets: [
			...constantConditions.ruleSets,
			{
				uid: "ruleset:fixture:fixture:0:enable",
				title: "enable gate",
				rules: [
					{
						...existsWhen("permit"),
						not: false,
					},
				],
			},
		],
		conditions: [
			...constantConditions.conditions,
			{
				uid: "condition:fixture:fixture:0:enable",
				title: "enable gate",
				ruleSets: [
					{
						ruleSetUid: "ruleset:fixture:fixture:0:enable",
						not: false,
					},
				],
			},
		],
	} satisfies Pick<ItemSchema.Type, "ruleSets" | "conditions">;

	const config = GameConfigSchema.parse({
		...base,
		meta: {
			...base.meta,
			board: {
				width: 3,
				height: 1,
			},
		},
		items: {
			...base.items,
			permit: {
				...constantConditions,
				...base.items.tool,
				uid: "permit",

				...localLogic,
			},
			result: {
				...constantConditions,
				...base.items.tool,
				uid: "result",

				...localLogic,
			},
			forge: {
				...constantConditions,
				...forge,
				lines: [
					{
						...constantLineConditions,
						uid: "blocked",
						title: "Blocked",
						description: "Blocked work",
						input: [
							material,
						],
						enable:
							blocker === "rule"
								? "condition:fixture:fixture:0:enable"
								: constantLineConditions.enable,
					},
					{
						...constantLineConditions,
						uid: "ready",
						title: "Ready",
						description: "Ready work",
						input: [],
					},
				],
				production: {
					maxQueueSize: 2,
					lines: [
						{
							uid: "blocked",
							lineUid: "blocked",
							runtimeMs: 1_000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
						{
							uid: "ready",
							lineUid: "ready",
							runtimeMs: 1_000,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},

				...localLogic,
			},
		},
	});
	const board = (x: number) => ({
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x,
			y: 0,
		},
	});
	const request = {
		id: "request:blocked",
		ownerItemId: "owner",
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "blocked",
		}),
	};
	const runtime: RuntimeSchema.Type = {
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
		defaultProductionByOwnerItemId: {},
		jobs: [],
		jobQueue: [
			request,
			{
				...request,
				id: "request:ready",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "ready",
				}),
			},
		],
		items: [
			{
				id: "owner",
				revision: "revision:owner",
				item: config.items.forge,

				location: board(0),
			},
			{
				id: "result",
				revision: "revision:result",
				item: config.items.result,

				location: board(2),
			},
			{
				id: "buffer",
				revision: "revision:buffer",
				item: config.items.water,

				location: {
					scope: "input",
					ownerItemId: "owner",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "blocked",
					}),
					inputIndex: 0,
				},
			},
		],
	};
	if (blocker !== "missing-input") {
		runtime.items.push({
			id: "supply",
			revision: "revision:supply",
			item: config.items.water,

			location: {
				scope: "board" as const,
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
		});
	}
	return {
		config,
		runtime,
		request,
	};
};
