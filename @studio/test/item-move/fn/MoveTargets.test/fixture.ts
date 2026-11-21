import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { timeConditions } from "~test/condition/support/timeConditions";

export const itemFn = (uid: number, fields: Record<string, unknown> = {}) => ({
	ui: "detail",
	trigger: "open",
	...timeConditions({
		daytime: 100000 + uid * 4,
		daytimeRuleSet: 100001 + uid * 4,
		nighttime: 100002 + uid * 4,
		nighttimeRuleSet: 100003 + uid * 4,
	}),
	uid,
	title: String(uid),
	artwork: {
		scale: 0.8,
		materialUid: 901,
	},
	...fields,
});
export const configFn = (items: Record<number, unknown>, extra: Record<string, unknown> = {}) =>
	GameConfigSchema.parse({
		materials: [
			createTestMaterial(901, 902, "art"),
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: 701,
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: 903,
		},
		meta: {
			id: "move-targets-test",
			title: "Move targets test",
			defaultSpaceSize: {
				width: 4,
				height: 2,
			},
		},
		spaces: [
			{
				atmosphereUid: 701,
				mask: [],
				uid: 201,
				title: "T",
				width: 4,
				height: 2,
				board: [],
			},
		],
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: 201,
			initialSpaceUids: [
				201,
			],
		},
		items,
		counters: [],
		groups: [],
		...extra,
	});
