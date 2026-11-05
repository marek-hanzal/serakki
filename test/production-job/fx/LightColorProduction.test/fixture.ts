import {
	constantConditions,
	constantOutcomeConditions,
	constantProductionConditions,
} from "~test/condition/support/constantConditions";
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
		...constantConditions,
		lines: [],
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
		type: "fixed",
		shadowCapacity: 1,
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
});
export const config = GameConfigSchema.parse({
	meta: {
		id: "color-rule-proof",
		title: "Color rule",
		board: {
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
					min: 0,
				},
			],
			conditions: [
				...constantConditions.conditions,
				{
					uid: "blue",
					title: "Blue",
					ruleSets: [
						{
							uid: "blue",
							title: "Blue light",
							rules: [
								{
									type: "light-color",
									color: "#0000FF",
									tolerance: 0.02,
									hintTrue: "Blue enough",
									hintFalse: "Wrong light",
								},
							],
							not: false,
						},
					],
				},
			],
			lines: [
				{
					uid: "work",
					title: "Work",
					enable: "blue",
					disable: "condition:never",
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
								...constantOutcomeConditions,
								weight: 1,
								roll: [
									{
										chance: 1,
										outcome: [
											{
												...constantOutcomeConditions,
												type: "counter",
												target: {
													type: "self",
												},
												counterUid: "energy",
												operation: "add",
												amount: 1,
											},
										],
									},
								],
							},
						],
					},
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "work",
						lineUid: "work",
						runtimeMs: 300,
						default: true,
						ui: "default",
						...constantProductionConditions,
					},
				],
			},
		},
	},
});
