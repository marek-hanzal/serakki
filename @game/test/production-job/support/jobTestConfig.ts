import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";

/** Numeric identities belong to this one synthetic project, never to runtime instances. */
export const JobTestUids = {
	forge: 11,
	water: 12,
	tool: 13,
	home: 21,
	initial: 22,
	remote: 23,
	room7: 24,
	atmosphere: 31,
	hero: 41,
	forgeArtwork: 51,
	waterArtwork: 52,
	toolArtwork: 53,
	forgeMaterial: 61,
	waterMaterial: 62,
	toolMaterial: 63,
	line: 101,
	slowLine: 102,
	toolCondition: 1005,
} as const;
const U = JobTestUids;

const baseItemFn = (uid: number, title: string, materialUid: number) => ({
	uid,
	title,
	description: title,
	ui: "production" as const,
	trigger: "open",
	artwork: {
		scale: 0.8,
		materialUid,
	},
});
export const createJobTestConfig = (runtimeMs = 1_000) =>
	GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			createTestMaterial(U.forgeMaterial, U.forgeArtwork, "artwork:forge"),
			createTestMaterial(U.waterMaterial, U.waterArtwork, "artwork:water"),
			createTestMaterial(U.toolMaterial, U.toolArtwork, "artwork:tool"),
		],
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
			id: "game:job",
			title: "Job test",
			defaultSpaceSize: {
				width: 5,
				height: 2,
			},
		},
		start: {
			timeOfDayMs: 43_200_000,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: {
			[U.forge]: {
				...baseItemFn(U.forge, "forge", U.forgeMaterial),
				conditions: [
					...timeConditions({
						daytime: 1001,
						daytimeRuleSet: 1002,
						nighttime: 1003,
						nighttimeRuleSet: 1004,
					}).conditions,
					{
						uid: U.toolCondition,
						title: "Tool nearby",
						root: {
							type: "range",
							min: 1,
							query: {
								distance: "far",
								selector: {
									type: "item",
									itemUid: U.tool,
								},
							},
						},
					},
				],
				production: {
					lines: [
						{
							uid: U.line,
							title: "Run",
							description: "Run the forge.",
							input: [
								{
									type: "materials",
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: U.water,
										},
									},
									quantity: 3,
								},
							],
							runWhile: U.toolCondition,
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs,
							ui: "default",
						},
					],
				},
			},
			[U.water]: {
				...timeConditions({
					daytime: 1011,
					daytimeRuleSet: 1012,
					nighttime: 1013,
					nighttimeRuleSet: 1014,
				}),
				...baseItemFn(U.water, "water", U.waterMaterial),
			},
			[U.tool]: {
				...timeConditions({
					daytime: 1021,
					daytimeRuleSet: 1022,
					nighttime: 1023,
					nighttimeRuleSet: 1024,
				}),
				...baseItemFn(U.tool, "tool", U.toolMaterial),
			},
		},
		spaces: [
			{
				uid: U.home,
				title: "home",
			},
			{
				uid: U.initial,
				title: "initial",
			},
			{
				uid: U.remote,
				title: "remote",
			},
			{
				uid: U.room7,
				title: "room-7",
			},
		].map(({ uid, title }) => ({
			uid,
			title,
			width: 5,
			height: 2,
			atmosphereUid: U.atmosphere,
			board: [],
		})),
	});

export namespace outputJobConfigFn {
	export interface Props {
		/** Replaces fields of the forge line; by default the line has no input and no runWhile. */
		readonly line?: Partial<z.input<typeof ProductionLineSchema>>;
		/** Plain tool-like output Items, or extra owners when they author `production`. */
		readonly items?: readonly (Partial<z.input<typeof ItemSchema>> & {
			readonly uid: number;
		})[];
		readonly size?: {
			readonly width: number;
			readonly height: number;
		};
	}
}

/** The Job fixture whose forge line produces an authored outcome without inputs. */
export const outputJobConfigFn = ({ line, items = [], size }: outputJobConfigFn.Props = {}) => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge];
	const tool = base.items[U.tool];
	const [baseLine] = forge.production?.lines ?? [];
	if (baseLine === undefined) throw new Error("Expected producer line fixture.");
	return GameConfigSchema.parse({
		...base,
		spaces: base.spaces.map((space) => ({
			...space,
			...size,
		})),
		items: {
			...base.items,
			...Object.fromEntries(
				items.map((item) => [
					item.uid,
					{
						...tool,
						conditions: [],
						title: `item-${item.uid}`,
						description: `item-${item.uid}`,
						...item,
					},
				]),
			),
			[U.forge]: {
				...forge,
				production: {
					lines: [
						{
							...baseLine,
							input: [],
							runWhile: undefined,
							...line,
						},
					],
				},
			},
		},
	});
};
