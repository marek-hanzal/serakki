import { constantLineConditions } from "~test/condition/support/constantConditions";
import { Effect } from "effect";

import { createMergeTestConfig } from "~test/item-merge/support/createMergeTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

export const boardFn = (x: number, spaceUid = "home"): BoardLocationSchema.Type => ({
	scope: "board",
	space: readSpaceInstanceIdFn({
		spaceUid,
	}),
	position: {
		x,
		y: 0,
	},
});

export const configFn = (action: "consume" | "spend" = "consume") => {
	const config = createMergeTestConfig({
		sourceUnits: {
			amount: 3,
		},
		targetUnits: {
			amount: 4,
		},
		rule: [
			{
				target: {
					type: "item",
					itemUid: "target",
				},
				action,
				effect: "stack",
				result: "result",
			},
			{
				target: {
					type: "item",
					itemUid: "result",
				},
				action,
				effect: "stack",
				result: "output",
			},
			{
				target: {
					type: "item",
					itemUid: "output",
				},
				action,
				effect: "stack",
				result: "output",
			},
		],
	});
	config.items.target.lifetime = {
		durationMs: 10_000,
		lines: [],
	};
	config.items.target.interval = {
		intervalMs: 1_000,
		lines: [],
	};
	config.items.result.units = {
		amount: 8,
		lines: [],
	};
	config.items.result.lifetime = {
		durationMs: 20_000,
		lines: [],
	};
	config.items.result.interval = {
		intervalMs: 2_000,
		lines: [],
	};
	for (const uid of [
		"target",
		"result",
	]) {
		config.items[uid].lines = [
			LineSchema.parse({
				...constantLineConditions,
				uid: `work:${uid}`,
				title: "Work",
				input: [],
			}),
		];
		config.items[uid].production = {
			maxQueueSize: config.items[uid].production?.maxQueueSize ?? 1,
			lines: [
				{
					uid: `work:${uid}`,
					lineUid: `work:${uid}`,
					runtimeMs: 1_000,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
			],
		};
	}
	config.items.blocker.merge = [
		{
			target: {
				type: "item",
				itemUid: "output",
			},
			action: "consume",
			effect: "restore",
		},
		{
			target: {
				type: "item",
				itemUid: "result",
			},
			action: "consume",
			effect: "restore",
		},
		{
			target: {
				type: "item",
				itemUid: "target",
			},
			action: "consume",
			effect: "restore",
		},
	];
	config.items["output:a"].merge = [
		{
			target: {
				type: "item",
				itemUid: "output",
			},
			action: "consume",
			effect: "remove",
		},
	];
	config.items["output:b"].merge = [
		{
			target: {
				type: "item",
				itemUid: "output",
			},
			action: "consume",
			effect: "replace",
			result: "target",
		},
	];
	config.items.portal = {
		...config.items["output:a"],
		uid: "portal",
		merge: [
			{
				action: "space",
				space: {
					type: "space",
					spaceUid: "remote",
				},
				effect: "keep",
			},
		],
	};
	return GameConfigSchema.parse(config);
};

export const stateFn = (items: StateSchema.Type["items"]) =>
	StateSchema.parse({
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
		items,
		jobs: [],
		jobQueue: [],
	});

export const originalStateFn = () => {
	const state = stateFn([
		{
			id: "food",
			itemUid: "source",
			location: boardFn(0),
		},
		{
			id: "original",
			itemUid: "target",
			location: boardFn(1),
			remainingUnits: 2,
			mergeSequence: 5,
			schedule: {
				remainingDurationMs: 7_000,
				remainingIntervalMs: 300,
				pulseSequence: 4,
			},
		},
	]);
	state.defaultProductionByOwnerItemId = {
		original: null,
	};
	return state;
};

export const mergeFx = (sourceId: string, targetId: string) =>
	Effect.gen(function* () {
		const runtime = yield* readRuntimeFx();
		const source = runtime.items.find(({ id }) => id === sourceId);
		const target = runtime.items.find(({ id }) => id === targetId);
		if (source === undefined || target === undefined)
			throw new Error("Missing stack merge participant.");
		return yield* mergeItemsFx({
			sourceItemId: source.id,
			sourceRevision: source.revision,
			targetItemId: target.id,
			targetRevision: target.revision,
		});
	});

export const activeFx = (itemUid: string) =>
	Effect.gen(function* () {
		const item = (yield* readRuntimeFx()).items.find(
			(candidate) => candidate.item.uid === itemUid && candidate.location.scope === "board",
		);
		if (item === undefined) throw new Error(`Missing active ${itemUid} form.`);
		return item;
	});
