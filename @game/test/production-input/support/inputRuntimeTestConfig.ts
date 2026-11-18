import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const InputTestUids = {
	workshop: 101,
	water: 102,
	stone: 103,
	home: 201,
	remote: 202,
	room2: 203,
	room4: 204,
	room7: 205,
	atmosphere: 301,
	artwork: 401,
	hero: 402,
	material: 501,
	build: 601,
	workshopTime: {
		daytime: 1001,
		daytimeRuleSet: 1002,
		nighttime: 1003,
		nighttimeRuleSet: 1004,
	},
	waterTime: {
		daytime: 1101,
		daytimeRuleSet: 1102,
		nighttime: 1103,
		nighttimeRuleSet: 1104,
	},
	stoneTime: {
		daytime: 1201,
		daytimeRuleSet: 1202,
		nighttime: 1203,
		nighttimeRuleSet: 1204,
	},
} as const;
const baseItem = (uid: number, title: string) => ({
	uid,
	title,
	description: title,
	ui: "production",
	trigger: "open",
	artwork: {
		scale: 0.8,
		materialUid: InputTestUids.material,
	},
});

export const inputRuntimeTestConfig = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(InputTestUids.material, InputTestUids.artwork),
	],
	atmospheres: [
		{
			uid: InputTestUids.atmosphere,
			title: "Default",
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
		},
	],
	cursors: {},
	resources: {
		hero: InputTestUids.hero,
	},
	meta: {
		id: "game:input-runtime",
		title: "Input runtime",
		defaultSpaceSize: {
			width: 5,
			height: 2,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: InputTestUids.home,
		initialSpaceUids: [
			InputTestUids.home,
		],
	},
	items: {
		[InputTestUids.workshop]: {
			...timeConditions(InputTestUids.workshopTime),
			...baseItem(InputTestUids.workshop, "Workshop"),
			production: {
				lines: [
					{
						uid: InputTestUids.build,
						title: "Build",
						description: "Build something.",
						input: [
							{
								type: "materials",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: InputTestUids.water,
									},
								},
								quantity: 3,
							},
						],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1000,
						ui: "default",
					},
				],
			},
		},
		[InputTestUids.water]: {
			...timeConditions(InputTestUids.waterTime),
			...baseItem(InputTestUids.water, "Water"),
		},
		[InputTestUids.stone]: {
			...timeConditions(InputTestUids.stoneTime),
			...baseItem(InputTestUids.stone, "Stone"),
		},
	},
	spaces: [
		{
			uid: InputTestUids.home,
			title: "home",
		},
		{
			uid: InputTestUids.remote,
			title: "remote",
		},
		{
			uid: InputTestUids.room2,
			title: "room-2",
		},
		{
			uid: InputTestUids.room4,
			title: "room-4",
		},
		{
			uid: InputTestUids.room7,
			title: "room-7",
		},
	].map((space) => ({
		...space,
		width: 5,
		height: 2,
		atmosphereUid: InputTestUids.atmosphere,
		board: [],
	})),
});

/** A caller supplies the actual admitted runtime Space identity. */
export const workshopLocation = (space: number) => ({
	space,
	position: {
		x: 0,
		y: 0,
	},
});
export const sourceLocation = (x: number, space: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
