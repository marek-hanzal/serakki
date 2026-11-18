import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const PlacementTestUids = {
	origin: 11,
	blocker: 12,
	log: 13,
	boardOnly: 14,
	limited: 15,
	replacement: 16,
	permit: 17,
	home: 21,
	room7: 22,
	remote: 23,
	atmosphere: 31,
	hero: 41,
	passive: 501,
} as const;
const U = PlacementTestUids;
const definitions = [
	{
		uid: U.origin,
		title: "origin",
	},
	{
		uid: U.blocker,
		title: "blocker",
	},
	{
		uid: U.log,
		title: "log",
	},
	{
		uid: U.boardOnly,
		title: "board-only",
	},
	{
		uid: U.limited,
		title: "limited",
	},
	{
		uid: U.replacement,
		title: "replacement",
	},
	{
		uid: U.permit,
		title: "permit",
	},
];
const simpleItem = ({ uid, title }: { uid: number; title: string }) => ({
	ui: "detail",
	trigger: "open",
	...timeConditions({
		daytime: 1000 + uid * 10,
		daytimeRuleSet: 1001 + uid * 10,
		nighttime: 1002 + uid * 10,
		nighttimeRuleSet: 1003 + uid * 10,
	}),
	uid,
	title,
	description: title,
	artwork: {
		scale: 0.8,
		materialUid: uid + 40,
	},
	...(uid === U.log
		? {
				counters: [
					{
						uid: U.passive,
						min: 0,
						max: 10,
						initial: 7,
					},
				],
			}
		: {}),
});
export const placementTestConfig = GameConfigSchema.parse({
	groups: [],
	counters: [
		{
			uid: U.passive,
			title: "Passive payload",
		},
	],
	materials: definitions.map(({ uid, title }) =>
		createTestMaterial(uid + 40, uid + 50, `artwork:${title}`),
	),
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
		id: "game:placement",
		title: "Placement",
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
	items: Object.fromEntries(
		definitions.map((row) => [
			row.uid,
			simpleItem(row),
		]),
	),
	spaces: [
		{
			uid: U.home,
			title: "home",
		},
		{
			uid: U.room7,
			title: "room-7",
		},
		{
			uid: U.remote,
			title: "remote",
		},
	].map((row) => ({
		...row,
		width: 4,
		height: 1,
		atmosphereUid: U.atmosphere,
		board: [],
	})),
});
/** Runtime Space identity is supplied by the admitted fixture, never derived from an authored UID. */
export const boardLocation = (x: number, space: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
export const configuredDrop = ({
	itemUid,
	placement,
	quantity,
}: {
	itemUid: number;
	placement: ItemOutcomeSchema.Type["placement"];
	quantity: number;
}) =>
	({
		subject: "item" as const,
		type: "item" as const,
		itemUid,
		placement,
		quantity: {
			min: quantity,
			max: quantity,
		},
	}) satisfies ItemOutcomeSchema.Type;
export const configuredOutput = (
	outcome: [
		ItemOutcomeSchema.Type,
		...ItemOutcomeSchema.Type[],
	],
) =>
	({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				roll: [
					{
						outcome,
						chance: 1,
					},
				],
			},
		],
	}) satisfies OutcomePlanSchema.Type;
