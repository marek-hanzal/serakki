import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	queueConfig,
	queueRuntimeFn,
	runtimeItemFn,
} from "~test/game-view/fx/readGameBoardActorsFx.queue.test/fixture";

const material = queueConfig.itemById
	.get("producer")!
	.production!.lines.find(({ uid }) => uid === "material")!;
const materialLineFn = (uid: string) => ({
	...material,
	uid,
	input: [
		...material.input,
		{
			type: "counter" as const,
			target: {
				type: "self" as const,
			},
			counterUid: "energy",
			cost: 2.5,
		},
	],
});
export const producer = ItemSchema.parse({
	...queueConfig.itemById.get("producer"),
	ui: "production",
	production: {
		maxQueueSize: 4,
		defaultLineUid: "hidden-default",
		lines: [
			{
				...materialLineFn("material:hidden-default"),
				uid: "hidden-default",
				runtimeMs: 1000,
				ui: "simple",
				visible: "condition:nighttime",
			},
			{
				...materialLineFn("material:first-use"),
				uid: "first-use",
				runtimeMs: 2000,
				ui: "default",
			},
			{
				...materialLineFn("material:second-use"),
				uid: "second-use",
				runtimeMs: 3000,
				ui: "simple",
			},
		],
	},
	counters: [
		{
			uid: "energy",
			title: "Energy",
			initial: 10,
			min: 0,
			max: 10,
		},
	],
	interval: [
		{
			uid: "phase",
			intervalMs: 8000,
			type: "sequence",
			outcome: [],
		},
	],
});
const { itemById, ...configFields } = queueConfig;
export const config = prepareGameConfigFn({
	...configFields,
	items: {
		...Object.fromEntries(itemById),
		producer,
	},
});
export const owner = RuntimeItemSchema.parse({
	...runtimeItemFn("owner"),
	item: producer,
	counters: {
		energy: {
			value: 3.25,
		},
	},
	schedule: {
		phase: {
			remainingMs: 900,
			pulseSequence: 0,
		},
	},
});
export const activeExecutionUid = readItemLineUseUidFn({
	type: "production",
	uid: "first-use",
});
export const runtime = RuntimeSchema.parse({
	...queueRuntimeFn(),
	items: [
		owner,
	],
	jobs: [
		{
			id: "accepted-job",
			ownerItemId: owner.id,
			executionUid: activeExecutionUid,
			durationMs: 2000,
			remainingMs: 1200,
		},
	],
});

export const createPaidDetailFixtureFn = () => {
	const executionUid = readItemLineUseUidFn({
		type: "production",
		uid: "first-use",
	});
	const accepted = RuntimeSchema.parse({
		...runtime,
		jobs: runtime.jobs.map((job) => ({
			...job,
			executionUid,
		})),
		jobQueue: [
			{
				id: "accepted-request",
				ownerItemId: owner.id,
				executionUid,
			},
		],
	});
	return {
		config,
		accepted,
	};
};
