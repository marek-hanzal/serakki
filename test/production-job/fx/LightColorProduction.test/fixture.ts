import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

const itemFn = (uid: string) =>
	ItemSchema.parse({
		uid,
		title: uid,
		ui: "detail",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "art",
		},
		...timeConditions,
	});
const lampFn = (uid: string, color: string, intensity: number) =>
	ItemSchema.parse({
		...itemFn(uid),
		lighting: {
			shadow: false,
			shadowOffset: {
				x: 0,
				y: 0,
			},
			occlusionColor: "#FFFFFF",
			source: {
				color,
				intensity,
				saturation: 0,
				radius: 4,
				itemTint: {
					color: "#FFFFFF",
					strength: 0,
				},
			},
		},
	});
const atmosphereFn = (uid: string, intensity: number) => ({
	uid,
	title: uid,
	lighting: {
		shadowCapacity: 1,
		frames: [
			{
				uid: "point-0",
				title: "All day",
				time: 0,
				blend: {
					duration: 0,
					angle: null,
					irregularity: 0,
				},
				frame: {
					board: {
						color: "#FF0000",
						intensity,
					},
					items: {
						color: "#FFFFFF",
						intensity: 0,
					},
					saturation: 0,
					maxBrightness: 0.1,
					bloom: 0,
				},
			},
		],
	},
});
export const config = GameConfigSchema.parse({
	meta: {
		id: "color-rule-proof",
		title: "Color rule",
		defaultSpaceSize: {
			width: 5,
			height: 2,
		},
	},
	resources: {
		hero: "hero",
	},
	cursors: {},
	materials: [
		createTestMaterial("art", "art"),
	],
	atmospheres: [
		atmosphereFn("dim-red", 0.01),
		atmosphereFn("strong-red", 0.2),
	],
	spaces: [
		{
			uid: "viewed",
			title: "Viewed",
			width: 5,
			height: 2,
			atmosphereUid: "dim-red",
			board: [],
		},
		{
			uid: "remote",
			title: "Remote",
			width: 5,
			height: 2,
			atmosphereUid: "dim-red",
			board: [
				{
					itemUid: "blue",
					x: 0,
					y: 0,
				},
				{
					itemUid: "owner",
					x: 1,
					y: 0,
				},
				{
					itemUid: "green",
					x: 2,
					y: 0,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: "viewed",
		initialSpaceUids: [
			"viewed",
			"remote",
		],
	},
	items: {
		blue: lampFn("blue", "#141EDC", 4),
		green: lampFn("green", "#00FF00", 0.005),
		owner: {
			...itemFn("owner"),
			counters: [
				{
					uid: "energy",
					title: "Energy",
					initial: 2,
					min: {
						base: 0,
					},
				},
			],
			conditions: [
				...timeConditions.conditions,
				{
					uid: "blue",
					title: "Blue",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: "blue",
						title: "Blue light",
						children: [
							{
								type: "light-color",
								color: "#0000FF",
								tolerance: 0.02,
								hint: "Wrong light",
							},
						],
						not: false,
					},
				},
			],

			production: {
				maxQueueSize: 1,
				defaultLineUid: "work",
				lines: [
					{
						uid: "work",
						title: "Work",
						input: [
							{
								type: "counter",
								target: {
									type: "self",
								},
								counterUid: "energy",
								cost: 1,
							},
						],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "counter",
													target: {
														type: "self",
													},
													counterUid: "energy",
													delta: 1,
												},
											],
										},
									],
								},
							],
						},
						available: "blue",
						runtimeMs: {
							base: 300,
						},
						ui: "default",
					},
				],
			},
		},
	},
});
