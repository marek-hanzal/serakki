import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	queueConfig,
	queueRuntimeFn,
	runtimeItemFn,
} from "~test/tile-presentation/fx/readTileActorsFx.queue.test/fixture";

export const producer = ItemSchema.parse({
	...queueConfig.itemById.get("producer"),
	ui: "production",
	lines: queueConfig.itemById.get("producer")?.lines.map((line) =>
		line.uid === "material"
			? {
					...line,
					input: [
						...line.input,
						{
							type: "counter",
							target: {
								type: "self",
							},
							counterUid: "energy",
							cost: 2.5,
						},
					],
				}
			: line,
	),
	production: {
		maxQueueSize: 4,
		lines: [
			{
				uid: "hidden-default",
				lineUid: "material",
				runtimeMs: 1000,
				default: true,
				ui: "simple",
				show: "condition:never",
				hide: "condition:never",
			},
			{
				uid: "first-use",
				lineUid: "material",
				runtimeMs: 2000,
				ui: "default",
				show: "condition:always",
				hide: "condition:never",
			},
			{
				uid: "second-use",
				lineUid: "material",
				runtimeMs: 3000,
				ui: "simple",
				show: "condition:always",
				hide: "condition:never",
			},
		],
	},
	counters: [
		{
			uid: "energy",
			name: "energy",
			title: "Energy",
			initial: 10,
			min: 0,
			max: 10,
		},
	],
	lifetime: {
		durationMs: 8000,
		lines: [],
	},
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
			min: 0,
			max: 4,
		},
	},
	schedule: {
		remainingDurationMs: 900,
	},
});
export const retiredExecutionUid = readItemLineUseUidFn({
	type: "production",
	uid: "retired-use",
});
export const runtime = RuntimeSchema.parse({
	...queueRuntimeFn(),
	items: [
		owner,
		{
			...runtimeItemFn("held", "supply"),
			location: {
				scope: "job",
				jobId: "accepted-job",
				inputIndex: 0,
			},
		},
	],
	jobs: [
		{
			id: "accepted-job",
			ownerItemId: owner.id,
			executionUid: retiredExecutionUid,
			lineUid: "material",
			durationMs: 5000,
			remainingMs: 1200,
		},
	],
});

export const createInfluencedDetailFixtureFn = () => {
	const influenced = ItemSchema.parse({
		...producer,
		production: {
			...producer.production,
			lines: producer.production?.lines.map((line) => ({
				...line,
				influences: [
					"overflow",
				],
			})),
		},
		influences: [
			{
				uid: "overflow",
				title: "Flag duration",
				conditionUid: "condition:fixture:fixture:0:disable",
				modifier: {
					type: "duration-multiplier",
					multiplier: Number.MAX_VALUE,
				},
			},
		],
	});
	const executionUid = readItemLineUseUidFn({
		type: "production",
		uid: "first-use",
	});
	const accepted = RuntimeSchema.parse({
		...runtime,
		items: runtime.items.map((item) =>
			item.id === owner.id
				? {
						...item,
						item: influenced,
					}
				: item,
		),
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
		config: prepareGameConfigFn({
			...configFields,
			items: {
				...Object.fromEntries(itemById),
				producer: influenced,
			},
		}),
		accepted,
		overflowed: {
			...accepted,
			items: [
				...accepted.items,
				runtimeItemFn("flag", "blocker", undefined, 2),
			],
		},
	};
};
