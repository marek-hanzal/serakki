import { Skb3 } from "~/engine-worker/constant/Skb3";
import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createDropFixtureFx, semanticReferenceFn } from "../support/dropItemFixture";
const U = {
	producer: 11,
	resource: 12,
	start: 21,
	atmosphere: 31,
	hero: 41,
	producerArtwork: 51,
	resourceArtwork: 52,
	producerMaterial: 61,
	resourceMaterial: 62,
	line: 101,
} as const;

const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(U.producerMaterial, U.producerArtwork, "artwork:producer"),
		createTestMaterial(U.resourceMaterial, U.resourceArtwork, "artwork:resource"),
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
		id: "game:item-primary-action",
		title: "Item primary action",
		defaultSpaceSize: {
			width: 3,
			height: 1,
		},
	},
	spaces: [
		{
			atmosphereUid: U.atmosphere,
			uid: U.start,
			title: "Start",
			width: 3,
			height: 1,
			board: [
				{
					itemUid: U.producer,
					x: 0,
					y: 0,
				},
				{
					itemUid: U.resource,
					x: 1,
					y: 0,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: U.start,
		initialSpaceUids: [
			U.start,
		],
	},
	items: {
		[U.producer]: {
			...timeConditions({
				daytime: 1001,
				daytimeRuleSet: 1002,
				nighttime: 1003,
				nighttimeRuleSet: 1004,
			}),
			uid: U.producer,
			title: "Producer",
			ui: "action",
			trigger: "action",
			description: "Produces resources.",
			artwork: {
				scale: 0.8,
				materialUid: U.producerMaterial,
			},

			production: {
				lines: [
					{
						uid: U.line,
						title: "Produce",
						description: "Produce one resource.",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1_000,
						ui: "default",
					},
				],
			},
		},
		[U.resource]: {
			ui: "detail",
			trigger: "open",
			...timeConditions({
				daytime: 1011,
				daytimeRuleSet: 1012,
				nighttime: 1013,
				nighttimeRuleSet: 1014,
			}),
			uid: U.resource,
			title: "Resource",
			description: "One resource.",
			artwork: {
				scale: 0.8,
				materialUid: U.resourceMaterial,
			},
		},
	},
});

describe("C++ Item primary Action", () => {
	it("admits the sole Action recipe and leaves a non-producing Item unchanged", async () => {
		const item = config.items[U.producer]!;
		for (const active of [
			false,
			true,
		]) {
			const authored = GameConfigSchema.parse({
				...config,
				items: {
					...config.items,
					[U.producer]: {
						...item,
						trigger: active ? "action" : "open",
						ui: active ? "action" : "detail",
						production: active ? item.production : undefined,
					},
				},
			});
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const fixture = yield* createDropFixtureFx(authored),
							before = fixture.readCheckpointFn(),
							owner = before.state.items.find(
								({ itemUid }) => itemUid === U.producer,
							)!;
						fixture.controlFn("view.set", {
							viewRevision: 1,
							boardObservationRevision: null,
							detail: {
								watchId: 1,
								target: {
									kind: "instance",
									itemId: owner.id,
								},
							},
						});
						const projection = fixture.viewFn().detail?.actionLine;
						expect(
							fixture.resultFn(
								fixture.commandFn({
									op: "ui.item.activate",
									payload: {
										origin: {
											kind: "tool",
										},
										item: semanticReferenceFn(owner),
									},
								}),
							),
						).toBe(
							active
								? Skb3.ActivationResult.Accepted
								: Skb3.ActivationResult.OpenDetail,
						);
						if (active) {
							expect(projection).toMatchObject({
								productionUid: U.line,
								playReady: true,
							});
							expect(fixture.readCheckpointFn().state.jobs).toMatchObject([
								{
									productionUid: U.line,
								},
							]);
						} else {
							expect(projection).toBeNull();
							expect(fixture.readCheckpointFn()).toEqual(before);
						}
					}),
				),
			);
		}
	});
});
