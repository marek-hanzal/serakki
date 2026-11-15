import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import {
	queueConfig,
	queueRuntimeFn,
	runtimeItemFn,
	QueueTestUids as U,
} from "~test/game-view/fx/readGameBoardActorsFx.queue.test/fixture";

export const DetailViewTestUids = {
	hiddenAction: 201,
	firstUse: 202,
	secondUse: 203,
	energy: 204,
	phase: 205,
	missingAvailable: 206,
	missingRunWhile: 207,
} as const;
const D = DetailViewTestUids;
const material = queueConfig.itemById
	.get(U.producer)!
	.production!.lines.find(({ uid }) => uid === U.materialLine)!;
export const producer = ItemSchema.parse({
	...queueConfig.itemById.get(U.producer),
	ui: "production",
	production: {
		lines: [
			{
				...material,
				uid: D.hiddenAction,
				runtimeMs: 1000,
				ui: "simple",
				visible: U.nighttime,
			},
			{
				...material,
				uid: D.firstUse,
				runtimeMs: 2000,
				ui: "default",
			},
			{
				...material,
				uid: D.secondUse,
				runtimeMs: 3000,
				ui: "simple",
			},
		],
	},
	counters: [
		{
			uid: D.energy,
			initial: 10,
			min: 0,
			max: 10,
		},
	],
	interval: [
		{
			uid: D.phase,
			intervalMs: 8000,
			type: "sequence",
			outcome: [],
		},
	],
});
const source = serializeGameConfigFn(queueConfig);
export const config = prepareGameConfigFn({
	...source,
	counters: [
		{
			uid: D.energy,
			title: "Energy",
		},
	],
	items: {
		...source.items,
		[U.producer]: producer,
	},
});
export const owner = RuntimeItemSchema.parse({
	...runtimeItemFn(3, 4),
	item: producer,
	counters: {
		[D.energy]: {
			min: 0,
			max: 10,
			value: 3.25,
		},
	},
	schedule: {
		[D.phase]: {
			remainingMs: 900,
		},
	},
});
export const activeProductionUid = D.firstUse;
export const runtime = RuntimeSchema.parse({
	...queueRuntimeFn(),
	items: [
		owner,
	],
	jobs: [
		{
			id: 9,
			ownerItemId: owner.id,
			productionUid: activeProductionUid,
			durationMs: 2000,
			remainingMs: 1200,
		},
	],
});
export const createPaidDetailFixtureFn = () => {
	const accepted = RuntimeSchema.parse({
		...runtime,
		jobs: runtime.jobs.map((job) => ({
			...job,
			productionUid: D.firstUse,
		})),
	});
	return {
		config,
		accepted,
	};
};
