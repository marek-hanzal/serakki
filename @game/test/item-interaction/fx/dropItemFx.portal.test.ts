import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createDropFixtureFx, exactReferenceFn } from "../support/dropItemFixture";
import { DropItemTestUids as U, configInput } from "../support/dropItemTestConfig";

const portalConfig = GameConfigSchema.parse({
	...configInput,
	counters: [],
	meta: {
		...configInput.meta,
		id: "game:portal-drop",
	},
	items: {
		...configInput.items,
		[U.water]: {
			...configInput.items[U.water],
			interactions: [
				{
					uid: 301,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.portal,
					},
					dragged: {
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
												type: "remove",
											},
										],
									},
								],
							},
						],
					},
				},
			],
		},
		[U.portal]: {
			...configInput.items[U.stone],
			...timeConditions({
				daytime: 1021,
				daytimeRuleSet: 1022,
				nighttime: 1023,
				nighttimeRuleSet: 1024,
			}),
			uid: U.portal,
			title: "Portal",
			description: "Portal",
			interactions: [
				{
					uid: 302,
					on: "apply" as const,
					selector: {
						type: "item",
						itemUid: U.stone,
					},
					dragged: {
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
												type: "remove",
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
				lines: [
					{
						uid: 303,
						title: "Travel",
						description: "Travel",
						input: [],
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
													type: "space",
													space: {
														type: "space",
														spaceUid: U.missingRoom,
													},
												},
											],
										},
									],
								},
							],
						},
						runtimeMs: 0,
						ui: "default",
					},
				],
			},
		},
	},
	groups: [],
});

// A destination outcome must not hijack the occupied target's ordinary drop semantics.
it.each([
	{
		itemUid: U.water,
		title: "water",
		kind: "interaction",
	},
	{
		itemUid: U.stone,
		title: "stone",
		kind: "swap",
	},
])(
	"uses ordinary $kind when dropping $title onto a Space-producing owner",
	async ({ itemUid, kind }) => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createDropFixtureFx(portalConfig),
						source = fixture.spawnFn(itemUid, 0),
						target = fixture.spawnFn(U.portal, 1);
					const { result } = fixture.dropFn({
						kind: "exact",
						source: exactReferenceFn(source),
						target: {
							kind: "slot",
							location: target.location,
							occupant: {
								itemId: target.id,
								revision: target.revision,
							},
						},
					});
					expect(result.kind).toBe(kind);
					const { state } = fixture.readCheckpointFn();
					expect(state.currentSpace).toBe(source.location.space);
					expect(
						state.items.every(
							({ location }) => location.space === source.location.space,
						),
					).toBe(true);
					expect(state.spaces).toHaveLength(1);
				}),
			),
		);
	},
);
