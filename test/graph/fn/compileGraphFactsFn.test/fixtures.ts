import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";

export const queryFn = (itemUid: string, distance = "far") => ({
	selector: {
		type: "item",
		itemUid,
	},
	distance,
});
export const itemFn = (uid: string, fields: Record<string, unknown> = {}) => ({
	uid,
	progress: "default",
	title: uid,
	artwork: {
		scale: 0.8,
		materialUid: "art",
	},
	...fields,
});
export const lineFn = (uid: string, fields: Record<string, unknown> = {}) => ({
	...constantLineConditions,
	uid,
	title: uid,
	description: uid,
	runtimeMs: 0,
	input: [],
	...fields,
});
export const expiryLineFn = (uid: string, outcome: ReturnType<typeof outputFn>) =>
	lineFn(uid, {
		trigger: "item-termination",
		terminationCause: "expired" as const,
		runtimeMs: 0,
		input: [],
		outcome,
	});
export const outputFn = (itemUid: string) => [
	{
		...constantOutcomeConditions,
		roll: [
			{
				type: "guaranteed",
				outcome: [
					{
						type: "item",
						itemUid,
						quantity: {
							min: 1,
							max: 1,
						},
						...constantOutcomeConditions,
					},
				],
			},
		],
	},
];
export const configFn = (items: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
	GameConfigSchema.parse({
		...constantConditions,
		materials: [
			createTestMaterial("art", "art"),
		],
		atmospheres: [
			{
				lighting: {
					type: "off",
					maxBrightness: 0.9,
					shadowCapacity: 1,
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: "hero",
		},
		meta: {
			id: "graph-test",
			title: "Graph test",
			board: {
				width: 4,
				height: 2,
			},
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				mask: [],
				uid: "T",
				title: "T",
				width: 4,
				height: 2,
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "T",
			initialSpaceUids: [
				"T",
			],
		},
		items,
		...extra,
	});

/** One compiler-valid world combining independent relation roles on the same item pair. */
export const adversarialConfigFn = () => {
	const exists = {
		type: "exists",
		query: queryFn("B"),
	};
	const absent = {
		type: "count",
		count: 0,
		query: queryFn("B", "self"),
	};
	const range = {
		type: "range",
		min: 0,
		max: 3,
		query: queryFn("B", "near-close"),
	};
	const enable = [
		{
			type: "enable",
			when: [
				absent,
				exists,
			],
		},
	];
	const mixedOutcome = [
		{
			weight: 7,
			...constantOutcomeConditions,
			enable: "blocked",
			roll: [
				{
					type: "chance",
					chance: 0,
					outcome: [
						{
							type: "item",
							itemUid: "B",
							quantity: {
								min: 2,
								max: 4,
							},
							placement: "random",
							...constantOutcomeConditions,
							enable: "blocked",
						},
						{
							type: "space",
							space: {
								type: "space",
								spaceUid: "T",
							},
							...constantOutcomeConditions,
							disable: "hidden",
						},
						{
							type: "space-reset",
							spaceUid: "T",
							...constantOutcomeConditions,
							enable: "blocked",
						},
						{
							type: "item",
							itemUid: "B",
							quantity: {
								min: 1,
								max: 1,
							},
							...constantOutcomeConditions,
						},
					],
				},
				{
					type: "guaranteed",
					outcome: [
						{
							type: "item",
							itemUid: "B",
							quantity: {
								min: 3,
								max: 3,
							},
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
		{
			weight: 2,
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "item",
							itemUid: "B",
							quantity: {
								min: 5,
								max: 8,
							},
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	];
	return configFn(
		{
			A: itemFn("A", {
				units: {
					amount: 20,
				},
				terminationMode: "kill-switch",
				lifetime: {
					enable: true,
					durationMs: 500,
					rules: enable,
				},
				interval: {
					intervalMs: 100,
				},
				lines: [
					lineFn("A-L", {
						trigger: "clock-interval",
						weight: 999,
						default: false,
						show: "visible",
						hide: "hidden",
						enable: "available",
						disable: "blocked",
						input: [
							{
								type: "materials",
								query: queryFn("B"),
								mode: "consume",
								quantity: {
									min: 1,
									max: 3,
								},
								units: {
									from: "self",
									cost: 2,
								},
							},
							{
								type: "materials",
								query: queryFn("B", "close"),
								mode: "reserve",
								quantity: {
									min: 1,
									max: 1,
								},
							},
							{
								type: "units",
								query: queryFn("B", "near"),
								units: {
									from: "target",
									cost: 3,
								},
							},
							{
								type: "units" as const,
								query: {
									distance: "self" as const,
									selector: {
										type: "item" as const,
										itemUid: "A",
									},
								},
								units: {
									from: "self",
									cost: 1,
								},
							},
							{
								type: "units",
								query: queryFn("A", "self"),
								units: {
									from: "target",
									cost: 1,
								},
							},
							{
								type: "units",
								query: queryFn("B", "close"),
								units: {
									from: "self",
									cost: 1,
								},
							},
						],
						outcome: mixedOutcome,
					}),
					expiryLineFn("A-expiry", outputFn("B")),
				],
				merge: [
					{
						target: {
							type: "item",
							itemUid: "B",
						},
						action: "spend",
						effect: "spend",
						outcome: outputFn("B"),
					},
					{
						target: {
							type: "item",
							itemUid: "B",
						},
						action: "consume",
						effect: "replace",
						result: "D",
					},
					{
						action: "space",
						space: {
							type: "space",
							spaceUid: "T",
						},
						effect: "replace",
						result: "D",
						outcome: outputFn("B"),
					},
				],
			}),
			B: itemFn("B", {
				units: {
					amount: 20,
				},
				lines: [
					lineFn("B-L", {
						input: [
							{
								type: "materials",
								query: queryFn("C"),
								quantity: {
									min: 1,
									max: 1,
								},
							},
						],
					}),
				],
			}),
			C: itemFn("C", {
				lines: [
					lineFn("C-L", {
						input: [
							{
								type: "materials",
								query: queryFn("A"),
								quantity: {
									min: 1,
									max: 1,
								},
							},
						],
					}),
				],
			}),
			D: itemFn("D"),
		},
		{
			ruleSets: [
				...constantConditions.ruleSets,
				{
					uid: "available",
					title: "Available",
					rules: [
						absent,
					],
				},
				{
					uid: "blocked",
					title: "Blocked",
					rules: [
						absent,
						exists,
					],
				},
				{
					uid: "visible",
					title: "Visible",
					rules: [
						exists,
					],
				},
				{
					uid: "hidden",
					title: "Hidden",
					rules: [
						range,
					],
				},
			],
			conditions: [
				...constantConditions.conditions,
				...[
					"available",
					"blocked",
					"visible",
					"hidden",
				].map((uid) => ({
					uid,
					title: uid,
					ruleSets: [
						{
							ruleSetUid: uid,
						},
					],
				})),
			],
			spaces: [
				{
					atmosphereUid: "atmosphere:default",
					mask: [],
					uid: "T",
					title: "T",
					width: 4,
					height: 2,
					board: [
						{
							itemUid: "A",
							x: 0,
							y: 0,
						},
						{
							itemUid: "B",
							x: 1,
							y: 0,
						},
						{
							itemUid: "B",
							x: 2,
							y: 0,
						},
					],
				},
			],
			start: {
				time: 720,
				currentSpaceUid: "T",
				initialSpaceUids: [
					"T",
				],
			},
		},
	);
};
