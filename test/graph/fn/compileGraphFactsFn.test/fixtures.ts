import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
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
	ui: "simple-production",
	trigger: "open",
	...constantConditions,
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

	input: [],
	...fields,
});
export const expiryLineFn = (uid: string, outcome: ReturnType<typeof outputFn>) =>
	lineFn(uid, {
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
						subject: "item" as const,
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
							subject: "item" as const,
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
							subject: "item" as const,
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
							subject: "item" as const,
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
							subject: "item" as const,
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

				lifetime: {
					durationMs: 500,
				},
				interval: {
					intervalMs: 100,
				},
				lines: [
					...[
						lineFn("A-L", {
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
							],
							outcome: mixedOutcome,
						}),
						expiryLineFn("A-expiry", outputFn("B")),
					],
					{
						uid: "interaction-line:e04830cc1ea727fee02771a5:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: OutcomeTableSchema.parse(
							outputFn("B").map((set) => ({
								...set,
								roll: [
									...set.roll,
									{
										type: "guaranteed",
										outcome: [
											{
												type: "item",
												subject: "self",
												placement: "drop",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							})),
						),
					},
					{
						uid: "interaction-line:fc8c05994609f0ea31c2e446:target",
						title: "target Apply/Receive",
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
												itemUid: "D",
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
						uid: "interaction-line:fc8c05994609f0ea31c2e446:dragged",
						title: "dragged Apply/Receive",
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
						uid: "interaction-line:3e705c72bfe4f3ce3cea30d0:target",
						title: "target Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: OutcomeTableSchema.parse(
							outputFn("B").map((set) => ({
								...set,
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "replace",
												itemUid: "D",
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
									...set.roll,
								],
							})),
						),
					},
					{
						uid: "interaction-line:3e705c72bfe4f3ce3cea30d0:dragged",
						title: "dragged Apply/Receive",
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
													spaceUid: "T",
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
				interactions: [
					{
						uid: "interaction:e04830cc1ea727fee02771a5",
						on: "apply" as const,
						first: "target",
						selector: {
							type: "item",
							itemUid: "B",
						},
						dragged: [
							{
								lineUid: "interaction-line:e04830cc1ea727fee02771a5:dragged",
								weight: 1,
							},
						],
					},
					{
						uid: "interaction:fc8c05994609f0ea31c2e446",
						on: "apply" as const,
						first: "dragged",
						selector: {
							type: "item",
							itemUid: "B",
						},
						dragged: [
							{
								lineUid: "interaction-line:fc8c05994609f0ea31c2e446:dragged",
								weight: 1,
							},
						],
						receiver: [
							{
								lineUid: "interaction-line:fc8c05994609f0ea31c2e446:target",
								weight: 1,
							},
						],
					},
					{
						uid: "interaction:3e705c72bfe4f3ce3cea30d0",
						on: "receive" as const,
						selector: {
							type: "any",
						},
						first: "dragged",
						dragged: [
							{
								lineUid: "interaction-line:3e705c72bfe4f3ce3cea30d0:dragged",
								weight: 1,
							},
						],
						receiver: [
							{
								lineUid: "interaction-line:3e705c72bfe4f3ce3cea30d0:target",
								weight: 1,
							},
						],
					},
				],
			}),
			B: itemFn("B", {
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
