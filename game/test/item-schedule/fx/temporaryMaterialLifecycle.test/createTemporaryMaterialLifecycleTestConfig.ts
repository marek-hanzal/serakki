import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const TemporaryMaterialTestUids = {
	owner: 11,
	temporary: 12,
	residue: 13,
	product: 14,
	blocker: 15,
	initial: 21,
	home: 22,
	atmosphere: 31,
	hero: 41,
	line: 101,
	phase: 111,
	interval: 112,
	buffer: 201,
} as const;
const U = TemporaryMaterialTestUids;
const baseItem = (id: number, title: string) => ({
	...timeConditions({
		daytime: 1000 + id * 10,
		daytimeRuleSet: 1001 + id * 10,
		nighttime: 1002 + id * 10,
		nighttimeRuleSet: 1003 + id * 10,
	}),
	uid: id,
	title,
	description: title,
	ui: "production" as const,
	trigger: "open",
	artwork: {
		scale: 0.8,
		materialUid: id + 40,
	},
});

const guaranteedOutput = (itemId: number) => ({
	type: "roll-set",
	sets: [
		{
			type: "roll",
			roll: [
				{
					chance: 1 as const,
					outcome: [
						{
							subject: "item" as const,
							type: "item" as const,
							itemUid: itemId,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop" as const,
						},
					],
				},
			],
		},
	],
});

export const createTemporaryMaterialLifecycleTestConfig = (runtimeMs = 1_000, quantity = 1) =>
	GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			{
				uid: U.owner,
				title: "owner",
			},
			{
				uid: U.temporary,
				title: "temporary",
			},
			{
				uid: U.residue,
				title: "residue",
			},
			{
				uid: U.product,
				title: "product",
			},
			{
				uid: U.blocker,
				title: "blocker",
			},
		].map(({ uid, title }) => createTestMaterial(uid + 40, uid + 50, `artwork:${title}`)),
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: U.atmosphere,
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: U.hero,
		},
		meta: {
			id: "game:temporary-material-lifecycle",
			title: "Temporary material lifecycle",
			defaultSpaceSize: {
				width: 3,
				height: 1,
			},
		},
		start: {
			time: 720,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: {
			[U.owner]: {
				...baseItem(U.owner, "owner"),

				production: {
					lines: [
						{
							uid: U.line,
							title: "Temporary material",
							description: "Consumes the required temporary materials.",
							input: [
								{
									type: "materials",
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: U.temporary,
										},
									},
									quantity: quantity,
								},
							],
							outcome: guaranteedOutput(U.product),
							runtimeMs,
							ui: "default",
						},
					],
				},
			},
			[U.temporary]: {
				...baseItem(U.temporary, "temporary"),
				interval: [
					{
						uid: U.phase,
						intervalMs: 600,
						type: "roll-set",
						sets: guaranteedOutput(U.residue).sets.map((set) => ({
							...set,
							roll: set.roll.map((roll) => ({
								...roll,
								outcome: [
									{
										type: "remove",
									},
									...roll.outcome,
								],
							})),
						})),
					},
				],
			},
			[U.residue]: {
				...baseItem(U.residue, "residue"),
			},
			[U.product]: {
				...baseItem(U.product, "product"),
			},
			[U.blocker]: {
				...baseItem(U.blocker, "blocker"),
			},
		},
		spaces: [
			{
				uid: U.initial,
				title: "initial",
				width: 3,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.home,
				title: "home",
				width: 3,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
		],
	});
