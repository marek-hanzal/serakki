import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";

export const boardFn = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
export const fixtureFn = () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		spaces: base.spaces.map((space) => ({
			...space,
			width: 3,
			height: 1,
		})),
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				production: {
					maxQueueSize: 2,
					lines: [
						{
							...base.items.forge.production!.lines[0],
							input: [],
						},
					],
				},
			},
		},
	});
	const itemFn = (id: string, x: number): RuntimeItemSchema.Type => ({
		id,
		item: config.items.forge,
		location: boardFn(x),
		revision: `revision:${id}`,
		interactionSequence: 7,
	});
	const owner = itemFn("owner", 0);
	const survivor = itemFn("survivor", 1);
	const peer = itemFn("peer", 2);
	const runtime: RuntimeSchema.Type = {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: boardFn(0).space,
		spaceUidByInstance: {
			[boardFn(0).space]: "home",
		},
		items: [
			owner,
			survivor,
			peer,
		],
		jobs: [
			{
				id: "job",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
				durationMs: 1000,
				remainingMs: 500,
			},
		],
		jobQueue: [
			{
				id: "queued",
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			},
		],
		defaultProductionByOwnerItemId: {
			[owner.id]: "line:forge:run",
			[survivor.id]: "line:forge:run",
		},
	};
	return {
		config,
		runtime,
		owner,
		survivor,
		peer,
	};
};
