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

export const configFn = (action: "consume" | "use" = "consume") => {
	const sourceLine = LineSchema.parse({
		...constantLineConditions,
		uid: "stack-source",
		title: "Dragged Item",
		input: [],
		outcome: [
			{
				weight: 1,
				...constantLineConditions,
				roll: [
					{
						type: "guaranteed",
						outcome: [
							action === "consume"
								? {
										type: "remove",
										...constantLineConditions,
									}
								: {
										type: "item",
										subject: "self",
										placement: "drop",
										...constantLineConditions,
									},
						],
					},
				],
			},
		],
	});
	const targets = [
		"target",
		"result",
		"output",
	] as const;
	const forms = [
		"result",
		"output",
		"output",
	] as const;
	const targetLines = forms.map((form, index) =>
		LineSchema.parse({
			...constantLineConditions,
			uid: `stack-target:${index}`,
			title: "Target Item",
			input: [],
			outcome: [
				{
					weight: 1,
					...constantLineConditions,
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "stack",
									itemUid: form,
									...constantLineConditions,
								},
							],
						},
					],
				},
			],
		}),
	);
	const rules = targets.map((itemUid, index) => ({
		uid: `stack-merge:${index}`,
		on: "dragged" as const,
		first: action === "consume" ? ("dragged" as const) : ("target" as const),
		target: {
			type: "item" as const,
			itemUid,
		},
		dragged: [
			{
				lineUid: sourceLine.uid,
				weight: 1,
			},
		],
		receiver: [
			{
				lineUid: targetLines[index].uid,
				weight: 1,
			},
		],
	}));
	const config = createMergeTestConfig({
		rule: [
			rules[0],
			...rules.slice(1),
		],
		lines: [
			sourceLine,
			...targetLines,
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
			uid: "merge:32eaea3e766dca3893387dc1",
			on: "dragged" as const,
			first: "dragged",
			target: {
				type: "item",
				itemUid: "output",
			},
			dragged: [
				{
					lineUid: "merge-line:32eaea3e766dca3893387dc1:dragged",
					weight: 1,
				},
			],
			receiver: [
				{
					lineUid: "merge-line:32eaea3e766dca3893387dc1:target",
					weight: 1,
				},
			],
		},
		{
			uid: "merge:28de40e087657b3fdbc17772",
			on: "dragged" as const,
			first: "dragged",
			target: {
				type: "item",
				itemUid: "result",
			},
			dragged: [
				{
					lineUid: "merge-line:28de40e087657b3fdbc17772:dragged",
					weight: 1,
				},
			],
			receiver: [
				{
					lineUid: "merge-line:28de40e087657b3fdbc17772:target",
					weight: 1,
				},
			],
		},
		{
			uid: "merge:5e96e4af39c28558834df5c0",
			on: "dragged" as const,
			first: "dragged",
			target: {
				type: "item",
				itemUid: "target",
			},
			dragged: [
				{
					lineUid: "merge-line:5e96e4af39c28558834df5c0:dragged",
					weight: 1,
				},
			],
			receiver: [
				{
					lineUid: "merge-line:5e96e4af39c28558834df5c0:target",
					weight: 1,
				},
			],
		},
	];
	config.items.blocker.lines.push(
		{
			uid: "merge-line:5e96e4af39c28558834df5c0:dragged",
			title: "dragged Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "remove",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
		{
			uid: "merge-line:5e96e4af39c28558834df5c0:target",
			title: "target Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "restore",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
	);
	config.items.blocker.lines.push(
		{
			uid: "merge-line:28de40e087657b3fdbc17772:dragged",
			title: "dragged Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "remove",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
		{
			uid: "merge-line:28de40e087657b3fdbc17772:target",
			title: "target Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "restore",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
	);
	config.items.blocker.lines.push(
		{
			uid: "merge-line:32eaea3e766dca3893387dc1:dragged",
			title: "dragged Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "remove",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
		{
			uid: "merge-line:32eaea3e766dca3893387dc1:target",
			title: "target Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "restore",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
	);
	config.items["output:a"].merge = [
		{
			uid: "merge:bf7f438a3b6d0cacc09f73d8",
			on: "dragged" as const,
			first: "dragged",
			target: {
				type: "item",
				itemUid: "output",
			},
			dragged: [
				{
					lineUid: "merge-line:bf7f438a3b6d0cacc09f73d8:dragged",
					weight: 1,
				},
			],
			receiver: [
				{
					lineUid: "merge-line:bf7f438a3b6d0cacc09f73d8:target",
					weight: 1,
				},
			],
		},
	];
	config.items["output:a"].lines.push(
		{
			uid: "merge-line:bf7f438a3b6d0cacc09f73d8:dragged",
			title: "dragged Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "remove",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
		{
			uid: "merge-line:bf7f438a3b6d0cacc09f73d8:target",
			title: "target Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "remove",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
	);
	config.items["output:b"].merge = [
		{
			uid: "merge:3c2d287cb055a52493ff5954",
			on: "dragged" as const,
			first: "dragged",
			target: {
				type: "item",
				itemUid: "output",
			},
			dragged: [
				{
					lineUid: "merge-line:3c2d287cb055a52493ff5954:dragged",
					weight: 1,
				},
			],
			receiver: [
				{
					lineUid: "merge-line:3c2d287cb055a52493ff5954:target",
					weight: 1,
				},
			],
		},
	];
	config.items["output:b"].lines.push(
		{
			uid: "merge-line:3c2d287cb055a52493ff5954:dragged",
			title: "dragged Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "remove",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
		{
			uid: "merge-line:3c2d287cb055a52493ff5954:target",
			title: "target Merge",
			enable: "condition:always",
			disable: "condition:never",
			input: [],
			outcome: [
				{
					weight: 1,
					enable: "condition:always",
					disable: "condition:never",
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "replace",
									itemUid: "target",
									enable: "condition:always",
									disable: "condition:never",
								},
							],
						},
					],
				},
			],
		},
	);
	config.items.portal = {
		...config.items["output:a"],
		uid: "portal",
		merge: [
			{
				uid: "merge:590e9cb00a478f84d4012ca1",
				on: "received" as const,
				first: "dragged",
				dragged: [
					{
						lineUid: "merge-line:590e9cb00a478f84d4012ca1:dragged",
						weight: 1,
					},
				],
			},
		],
		lines: [
			{
				uid: "merge-line:590e9cb00a478f84d4012ca1:dragged",
				title: "dragged Merge",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: [
					{
						weight: 1,
						enable: "condition:always",
						disable: "condition:never",
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "item",
										subject: "self",
										placement: "drop",
										destination: {
											type: "space",
											spaceUid: "remote",
										},
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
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
