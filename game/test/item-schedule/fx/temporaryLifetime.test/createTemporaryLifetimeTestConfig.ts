import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const TemporaryTestUids = {
	blocker: 11,
	result: 12,
	temporaryPlain: 13,
	temporaryOutput: 14,
	producer: 15,
	home: 21,
	atmosphere: 31,
	hero: 41,
	plainPhase: 111,
	outputPhase: 112,
	line: 101,
	expiry: 102,
} as const;
const U = TemporaryTestUids;
const baseItem = ({ id, title }: { id: number; title: string }) => ({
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

const guaranteedOutput = ({ itemId }: { itemId: number }) => ({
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

const expiryLineFn = (uid: number, outcome: ReturnType<typeof guaranteedOutput>) => ({
	uid,
	title: "Expiry",
	description: "Expiry",
	input: [],
	outcome,
});

export const createTemporaryLifetimeTestConfig = () =>
	GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			{
				uid: U.blocker,
				title: "blocker",
			},
			{
				uid: U.result,
				title: "result",
			},
			{
				uid: U.temporaryPlain,
				title: "temporaryPlain",
			},
			{
				uid: U.temporaryOutput,
				title: "temporaryOutput",
			},
			{
				uid: U.producer,
				title: "producer",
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
			id: "game:temporary-lifetime",
			title: "Temporary lifetime test",
			defaultSpaceSize: {
				width: 4,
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
			[U.blocker]: {
				...baseItem({
					id: U.blocker,
					title: "blocker",
				}),
			},
			[U.result]: {
				...baseItem({
					id: U.result,
					title: "result",
				}),
			},
			[U.temporaryPlain]: {
				...baseItem({
					id: U.temporaryPlain,
					title: "temporaryPlain",
				}),
				interval: [
					{
						uid: U.plainPhase,
						intervalMs: 600,
						type: "sequence",
						outcome: [],
					},
				],
			},
			[U.temporaryOutput]: {
				...baseItem({
					id: U.temporaryOutput,
					title: "temporaryOutput",
				}),
				interval: [
					{
						uid: U.outputPhase,
						intervalMs: 600,
						...(expiryLineFn(
							U.expiry,
							guaranteedOutput({
								itemId: U.result,
							}),
						).outcome ?? {
							type: "sequence",
							outcome: [],
						}),
					},
				],
			},
			[U.producer]: {
				...baseItem({
					id: U.producer,
					title: "producer",
				}),

				production: {
					lines: [
						{
							uid: U.line,
							title: "Temporary",
							description: "Produces one temporary item.",
							input: [],
							outcome: guaranteedOutput({
								itemId: U.temporaryPlain,
							}),
							runtimeMs: 200,
							ui: "default",
						},
					],
				},
			},
		},
		spaces: [
			{
				uid: U.home,
				title: "home",
				width: 4,
				height: 1,
				atmosphereUid: U.atmosphere,
				board: [],
			},
		],
	});
