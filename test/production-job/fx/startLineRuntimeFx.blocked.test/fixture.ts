import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { existsWhen } from "~test/production-job/support/lineTestRuntime";

export const BlockedUids = {
	permit: 14,
	result: 15,
	blocked: 201,
	ready: 202,
	enable: 2001,
	enableGroup: 2002,
	daytime: 1001,
} as const;
export const BlockedIds = {
	space: 1,
	owner: 1001,
	result: 1002,
	buffer: 1003,
	supply: 1004,
	ownerRevision: 3001,
	resultRevision: 3002,
	bufferRevision: 3003,
	supplyRevision: 3004,
} as const;

export type Blocker = "missing-input" | "rule";

export const createBlockedStartFixture = (blocker: Blocker) => {
	const base = createJobTestConfig();
	const forge = base.items[JobTestUids.forge];
	const material = {
		type: "materials",
		query: {
			distance: "far" as const,
			selector: {
				type: "item",
				itemUid: JobTestUids.water,
			},
		},
		quantity: 2,
	};
	const localLogic = {
		conditions: [
			...forge.conditions,
			{
				uid: BlockedUids.enable,
				title: "enable gate",
				root: {
					type: "group" as const,
					operator: "and" as const,
					uid: BlockedUids.enableGroup,
					title: "enable gate",
					children: [
						{
							...existsWhen(BlockedUids.permit),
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
		counters: [],
		meta: {
			...base.meta,
			defaultSpaceSize: {
				width: 3,
				height: 1,
			},
		},
		items: {
			...base.items,
			[BlockedUids.permit]: {
				...base.items[JobTestUids.tool],
				uid: BlockedUids.permit,
				conditions: [],
			},
			[BlockedUids.result]: {
				...base.items[JobTestUids.tool],
				uid: BlockedUids.result,
				conditions: [],
			},
			[JobTestUids.forge]: {
				...forge,

				production: {
					lines: [
						{
							uid: BlockedUids.blocked,
							title: "Blocked",
							description: "Blocked work",
							input: [
								material,
							],
							runWhile: blocker === "rule" ? BlockedUids.enable : BlockedUids.daytime,
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 1_000,
							ui: "default",
						},
						{
							uid: BlockedUids.ready,
							title: "Ready",
							description: "Ready work",
							input: [],
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 1_000,
							ui: "default",
						},
					],
				},

				...localLogic,
			},
		},
		groups: [],
	});
	const board = (x: number) => ({
		space: BlockedIds.space,
		position: {
			x,
			y: 0,
		},
	});

	const runtime: RuntimeSchema.Type = {
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: BlockedIds.space,
		spaces: [
			{
				id: BlockedIds.space,
				ownerId: 0,
				creatingDef: JobTestUids.home,
				activeDef: JobTestUids.home,
			},
		],
		jobs: [],
		items: [
			{
				id: BlockedIds.owner,
				revision: BlockedIds.ownerRevision,
				item: config.items[JobTestUids.forge],

				location: board(0),
			},
			{
				id: BlockedIds.result,
				revision: BlockedIds.resultRevision,
				item: config.items[BlockedUids.result],

				location: board(2),
			},
			{
				id: BlockedIds.buffer,
				revision: BlockedIds.bufferRevision,
				item: config.items[JobTestUids.water],

				location: board(1),
			},
		],
	};
	if (blocker !== "missing-input") {
		runtime.items.push({
			id: BlockedIds.supply,
			revision: BlockedIds.supplyRevision,
			item: config.items[JobTestUids.water],

			location: {
				space: BlockedIds.space,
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
	};
};
