import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { timeConditions } from "~test/condition/support/timeConditions";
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
		quantity: 2,
	};
	const localLogic = {
		conditions: [
			...timeConditions.conditions,
			{
				uid: "condition:fixture:fixture:0:enable",
				title: "enable gate",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: "ruleset:fixture:fixture:0:enable",
					title: "enable gate",
					children: [
						{
							...existsWhen("permit"),
							not: false,
						},
					],
					not: false,
				},
			},
		],
	} satisfies Pick<ItemSchema.Type, "conditions">;

	const config = GameConfigSchema.parse({
		...base,
		meta: {
			...base.meta,
			defaultSpaceSize: {
				width: 3,
				height: 1,
			},
		},
		items: {
			...base.items,
			permit: {
				...timeConditions,
				...base.items.tool,
				uid: "permit",

				...localLogic,
			},
			result: {
				...timeConditions,
				...base.items.tool,
				uid: "result",

				...localLogic,
			},
			forge: {
				...timeConditions,
				...forge,
				counters: [
					{
						uid: "energy",
						title: "Energy",
						min: 0,
						max: 2,
						initial: 2,
					},
				],

				production: {
					maxQueueSize: 2,
					lines: [
						{
							uid: "blocked",
							title: "Blocked",
							description: "Blocked work",
							input: [
								{
									type: "counter",
									target: {
										type: "self",
									},
									counterUid: "energy",
									cost: 1,
								},
								material,
							],
							available:
								blocker === "rule"
									? "condition:fixture:fixture:0:enable"
									: "condition:daytime",
							runtimeMs: {
								base: 1_000,
							},
							ui: "default",
						},
						{
							uid: "ready",
							title: "Ready",
							description: "Ready work",
							input: [],
							runtimeMs: {
								base: 1_000,
							},
							ui: "default",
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
				counters: {
					energy: {
						value: 2,
					},
				},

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

				location: board(1),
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
					x: 3,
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
