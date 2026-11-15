import { Effect } from "effect";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { timeConditions } from "~test/condition/support/timeConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export const LineRunTestUids = {
	workshop: 101,
	water: 102,
	permit: 103,
	blocker: 104,
	home: 201,
	room7: 202,
	room8: 203,
	room9: 204,
	atmosphere: 301,
	artwork: 401,
	hero: 402,
	material: 501,
	build: 601,
	workshopLogic: {
		daytime: 1001,
		daytimeRuleSet: 1002,
		nighttime: 1003,
		nighttimeRuleSet: 1004,
		permit: 1005,
		permitGroup: 1006,
		blocker: 1007,
		blockerGroup: 1008,
		ready: 1009,
		readyGroup: 1010,
	},
	waterLogic: {
		daytime: 1101,
		daytimeRuleSet: 1102,
		nighttime: 1103,
		nighttimeRuleSet: 1104,
		permit: 1105,
		permitGroup: 1106,
		blocker: 1107,
		blockerGroup: 1108,
		ready: 1109,
		readyGroup: 1110,
	},
	permitLogic: {
		daytime: 1201,
		daytimeRuleSet: 1202,
		nighttime: 1203,
		nighttimeRuleSet: 1204,
		permit: 1205,
		permitGroup: 1206,
		blocker: 1207,
		blockerGroup: 1208,
		ready: 1209,
		readyGroup: 1210,
	},
	blockerLogic: {
		daytime: 1301,
		daytimeRuleSet: 1302,
		nighttime: 1303,
		nighttimeRuleSet: 1304,
		permit: 1305,
		permitGroup: 1306,
		blocker: 1307,
		blockerGroup: 1308,
		ready: 1309,
		readyGroup: 1310,
	},
} as const;
export const LineRunRuntimeIds = {
	home: 1,
	workshop: 2001,
	permit: 2002,
	blocker: 2003,
	workshopRevision: 3001,
	permitRevision: 3002,
	blockerRevision: 3003,
} as const;

const itemFn = (uid: number, title: string) => ({
	uid,
	title,
	description: title,
	ui: "production",
	trigger: "open",
	artwork: {
		scale: 0.8,
		materialUid: LineRunTestUids.material,
	},
});
const factFn = (itemUid: number): RuleSchema.Type => ({
	type: "range",
	min: 1,
	not: false,
	query: {
		distance: "far",
		selector: {
			type: "item",
			itemUid,
		},
	},
});
interface LogicUids {
	daytime: number;
	daytimeRuleSet: number;
	nighttime: number;
	nighttimeRuleSet: number;
	permit: number;
	permitGroup: number;
	blocker: number;
	blockerGroup: number;
	ready: number;
	readyGroup: number;
}
const localLogicFn = (uids: LogicUids) =>
	({
		conditions: [
			...timeConditions(uids).conditions,
			{
				uid: uids.permit,
				title: "Permit",
				root: {
					type: "group",
					operator: "and",
					uid: uids.permitGroup,
					title: "Permit",
					children: [
						{
							...factFn(LineRunTestUids.permit),
							hint: "Bring a permit.",
						},
					],
					not: false,
				},
			},
			{
				uid: uids.blocker,
				title: "Blocker",
				root: {
					type: "group",
					operator: "and",
					uid: uids.blockerGroup,
					title: "Blocker",
					children: [
						{
							...factFn(LineRunTestUids.blocker),
							hint: "Remove the blocker.",
						},
					],
					not: false,
				},
			},
			{
				uid: uids.ready,
				title: "Permit without blocker",
				root: {
					type: "group",
					operator: "and",
					uid: uids.readyGroup,
					title: "Permit without blocker",
					not: false,
					children: [
						{
							...factFn(LineRunTestUids.blocker),
							not: true,
							hint: "Remove the blocker.",
						},
						{
							...factFn(LineRunTestUids.permit),
							hint: "Bring a permit.",
						},
					],
				},
			},
		],
	}) satisfies Pick<ItemSchema.Type, "conditions">;

export const lineRunTestConfig = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(LineRunTestUids.material, LineRunTestUids.artwork),
	],
	atmospheres: [
		{
			uid: LineRunTestUids.atmosphere,
			title: "Default",
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
		},
	],
	cursors: {},
	resources: {
		hero: LineRunTestUids.hero,
	},
	meta: {
		id: "game:line-run",
		title: "Line run",
		defaultSpaceSize: {
			width: 5,
			height: 2,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: LineRunTestUids.home,
		initialSpaceUids: [
			LineRunTestUids.home,
		],
	},
	items: {
		[LineRunTestUids.workshop]: {
			...itemFn(LineRunTestUids.workshop, "Workshop"),
			...localLogicFn(LineRunTestUids.workshopLogic),
			production: {
				lines: [
					{
						uid: LineRunTestUids.build,
						title: "Build",
						description: "Build something.",
						input: [
							{
								type: "materials",
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: LineRunTestUids.water,
									},
								},
								quantity: 3,
							},
						],
						runWhile: LineRunTestUids.workshopLogic.ready,
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1000,
						ui: "default",
						visible: LineRunTestUids.workshopLogic.ready,
					},
				],
			},
		},
		[LineRunTestUids.water]: {
			...itemFn(LineRunTestUids.water, "Water"),
			...localLogicFn(LineRunTestUids.waterLogic),
		},
		[LineRunTestUids.permit]: {
			...itemFn(LineRunTestUids.permit, "Permit"),
			...localLogicFn(LineRunTestUids.permitLogic),
		},
		[LineRunTestUids.blocker]: {
			...itemFn(LineRunTestUids.blocker, "Blocker"),
			...localLogicFn(LineRunTestUids.blockerLogic),
		},
	},
	spaces: [
		{
			uid: LineRunTestUids.home,
			title: "Home",
		},
		{
			uid: LineRunTestUids.room7,
			title: "room-7",
		},
		{
			uid: LineRunTestUids.room8,
			title: "room-8",
		},
		{
			uid: LineRunTestUids.room9,
			title: "room-9",
		},
	].map((space) => ({
		...space,
		width: 5,
		height: 2,
		atmosphereUid: LineRunTestUids.atmosphere,
		mask: [],
		board: [],
	})),
});

// Read-only availability fixtures preserve exact payload revisions; they are never published as a Game.
export const lineRunRuntime = ({
	blocker = false,
	permit = false,
	water = 0,
}: {
	blocker?: boolean;
	permit?: boolean;
	water?: number;
}) => {
	const space = LineRunRuntimeIds.home;
	const items: RuntimeItemSchema.Type[] = [
		{
			id: LineRunRuntimeIds.workshop,
			item: lineRunTestConfig.items[LineRunTestUids.workshop],
			location: {
				space,
				position: {
					x: 0,
					y: 0,
				},
			},
			revision: LineRunRuntimeIds.workshopRevision,
		},
	];
	if (permit)
		items.push({
			id: LineRunRuntimeIds.permit,
			item: lineRunTestConfig.items[LineRunTestUids.permit],
			location: {
				space,
				position: {
					x: 1,
					y: 0,
				},
			},
			revision: LineRunRuntimeIds.permitRevision,
		});
	if (blocker)
		items.push({
			id: LineRunRuntimeIds.blocker,
			item: lineRunTestConfig.items[LineRunTestUids.blocker],
			location: {
				space,
				position: {
					x: 0,
					y: 1,
				},
			},
			revision: LineRunRuntimeIds.blockerRevision,
		});
	const allocator = Effect.runSync(makeRuntimeIdAllocatorFx(LineRunRuntimeIds.blockerRevision));
	for (let index = 0; index < water; index++)
		items.push({
			id: Effect.runSync(allocator.issue),
			revision: Effect.runSync(allocator.issue),
			item: lineRunTestConfig.items[LineRunTestUids.water],
			location: {
				space,
				position: {
					x: index + 2,
					y: 1,
				},
			},
		});
	return {
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: space,
		spaces: [
			{
				id: space,
				ownerId: 0,
				creatingDef: LineRunTestUids.home,
				activeDef: LineRunTestUids.home,
			},
		],
		items,
		jobs: [],
	} satisfies RuntimeSchema.Type;
};
