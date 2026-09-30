import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const materialInputFn = (itemUid: string, quantity: number) => ({
	type: "materials" as const,
	query: {
		selector: {
			type: "item" as const,
			itemUid,
		},
		distance: "far" as const,
	},
	mode: "consume" as const,
	quantity: {
		min: quantity,
		max: quantity,
	},
});

export const production = {
	meta: {
		id: "website-production",
		title: "The Department of Good Intentions",
		board: {
			width: 4,
			height: 5,
		},
	},
	resources: {
		hero: "workshop",
	},
	start: {
		currentSpace: 0,
		spaces: [
			{
				space: 0,
				templateUid: "production-demo",
			},
		],
	},
	templates: [
		{
			uid: "production-demo",
			title: "A little workshop",
			width: 4,
			height: 5,
			board: [
				{
					x: 1,
					y: 0,
					itemUid: "workshop",
				},
				{
					x: 0,
					y: 1,
					itemUid: "paper",
				},
				{
					x: 1,
					y: 1,
					itemUid: "paper",
				},
				{
					x: 2,
					y: 1,
					itemUid: "paper",
				},
				{
					x: 0,
					y: 2,
					itemUid: "wood",
				},
				{
					x: 1,
					y: 2,
					itemUid: "wood",
				},
				{
					x: 2,
					y: 2,
					itemUid: "wood",
				},
				{
					x: 0,
					y: 3,
					itemUid: "stone",
				},
				{
					x: 1,
					y: 3,
					itemUid: "stone",
				},
				{
					x: 2,
					y: 3,
					itemUid: "stone",
				},
			],
		},
	],
	items: {
		workshop: {
			uid: "workshop",
			title: "The Department of Good Intentions",
			description:
				"A tiny camp with a three-job queue and a deeply optimistic planning department. Turn a few loose supplies into somewhere to begin.",
			ui: "default",
			music: "do3ht3r9ylfqeyv8dpvqyxsd",
			artwork: {
				scale: 1,
				default: [
					"workshop",
				],
			},
			maxQueueSize: 3,
			lines: [
				{
					uid: "production-lumber-plan",
					title: "A respectable excuse to chop trees",
					description:
						"One sheet of paper, one pile of wood, and suddenly the forest has a meeting on its calendar.",
					artwork: "lumber-camp",
					runtimeMs: 3000,
					trigger: "manual",
					weight: 1,
					default: true,
					show: true,
					enable: true,
					input: [
						materialInputFn("paper", 1),
						materialInputFn("wood", 1),
					],
					outcome: [
						{
							weight: 1,
							rules: [],
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "item",
											itemUid: "lumber-plan",
											quantity: {
												min: 1,
												max: 1,
											},
											placement: "drop",
											rules: [],
										},
									],
								},
							],
						},
					],
					rules: [],
				},
				{
					uid: "production-stone-plan",
					title: "Give that rock a day job",
					description:
						"Paperwork turns an idle rock into a business opportunity. The rock was not consulted.",
					artwork: "stonemason-camp",
					runtimeMs: 4000,
					trigger: "manual",
					weight: 1,
					default: false,
					show: true,
					enable: true,
					input: [
						materialInputFn("paper", 1),
						materialInputFn("stone", 1),
					],
					outcome: [
						{
							weight: 1,
							rules: [],
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "item",
											itemUid: "stone-plan",
											quantity: {
												min: 1,
												max: 1,
											},
											placement: "drop",
											rules: [],
										},
									],
								},
							],
						},
					],
					rules: [],
				},
				{
					uid: "production-house-plan",
					title: "A roof for your questionable decisions",
					description:
						"A little paper and two piles of wood. Somewhere warm to make your next glorious mistake.",
					artwork: "house",
					runtimeMs: 5000,
					trigger: "manual",
					weight: 1,
					default: false,
					show: true,
					enable: true,
					input: [
						materialInputFn("paper", 1),
						materialInputFn("wood", 2),
					],
					outcome: [
						{
							weight: 1,
							rules: [],
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "item",
											itemUid: "house-plan",
											quantity: {
												min: 1,
												max: 1,
											},
											placement: "drop",
											rules: [],
										},
									],
								},
							],
						},
					],
					rules: [],
				},
			],
		},
		paper: {
			uid: "paper",
			title: "Paper - Tier 1",
			description:
				"Civilization runs on wood, stone, and paperwork. Mostly paperwork. Blueprints, notes, and better ideas all need somewhere to be written.",
			ui: "simple",
			artwork: {
				scale: 1,
				default: [
					"paper",
				],
			},
			maxQueueSize: 1,
			lines: [],
		},
		wood: {
			uid: "wood",
			title: "Wood - Tier 1",
			description:
				"Freshly liberated from a tree. Basic, versatile, and destined to become almost everything before metal starts showing off.",
			ui: "simple",
			artwork: {
				scale: 1,
				default: [
					"wood",
				],
			},
			maxQueueSize: 1,
			lines: [],
		},
		stone: {
			uid: "stone",
			title: "Stone - Tier 1",
			description:
				"Heavy, stubborn, useful. Civilization likes to pretend stone becomes architecture through planning rather than lifting.",
			ui: "simple",
			artwork: {
				scale: 1,
				default: [
					"stone",
				],
			},
			maxQueueSize: 1,
			lines: [],
		},
		"lumber-plan": {
			uid: "lumber-plan",
			title: "Lumber Camp Blueprint",
			description:
				"Plans for a camp dedicated to turning nearby trees into a reliable supply of wood. Forestry, with fewer meetings.",
			ui: "simple",
			artwork: {
				scale: 1,
				default: [
					"blueprint",
					"lumber-camp",
				],
			},
			maxQueueSize: 1,
			lines: [],
		},
		"stone-plan": {
			uid: "stone-plan",
			title: "Stonemason Camp Blueprint",
			description:
				"Plans for making stone somebody's full-time problem. Heavy work, solid results.",
			ui: "simple",
			artwork: {
				scale: 1,
				default: [
					"blueprint",
					"stonemason-camp",
				],
			},
			maxQueueSize: 1,
			lines: [],
		},
		"house-plan": {
			uid: "house-plan",
			title: "House - Tier 1 Blueprint",
			description:
				"Proof on paper that four walls and a roof are somehow a major technological milestone.",
			ui: "simple",
			artwork: {
				scale: 1,
				default: [
					"blueprint",
					"house",
				],
			},
			maxQueueSize: 1,
			lines: [],
		},
	},
} satisfies GameConfigSchema.Type;
