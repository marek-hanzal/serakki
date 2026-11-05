import { constantConditions } from "~test/condition/support/constantConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { inputRuntimeTestConfig } from "~test/production-input/support/inputRuntimeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

it("returns locally admitted deliveries after their transported owner is erased in another space", () => {
	const config = GameConfigSchema.parse({
		...inputRuntimeTestConfig,
		spaces: [
			...inputRuntimeTestConfig.spaces,
			{
				atmosphereUid: "atmosphere:default",
				uid: "empty",
				title: "Empty",
				width: 2,
				height: 1,
				board: [],
			},
		],
		items: {
			...inputRuntimeTestConfig.items,
			portal: {
				...constantConditions,
				...inputRuntimeTestConfig.items.stone,
				uid: "portal",
				interactions: [
					{
						uid: "interaction:291e95d2f39943773e5c5664",
						on: "receive" as const,
						selector: {
							type: "any",
						},
						dragged: [
							{
								lineUid: "interaction-line:291e95d2f39943773e5c5664:dragged",
								weight: 1,
							},
						],
					},
				],
				lines: [
					{
						uid: "interaction-line:291e95d2f39943773e5c5664:dragged",
						title: "dragged Apply/Receive",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									enable: "condition:always",
									disable: "condition:never",
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "item",
													subject: "self",
													placement: "drop",
													destination: {
														type: "space",
														spaceUid: "room-7",
													},
													enable: "condition:always",
													disable: "condition:never",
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
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			for (const [id, itemId, x, space] of [
				[
					"owner",
					"workshop",
					0,
					"home",
				],
				[
					"water1",
					"water",
					1,
					"home",
				],
				[
					"water2",
					"water",
					2,
					"home",
				],
				[
					"water3",
					"water",
					3,
					"home",
				],
				[
					"portal",
					"portal",
					4,
					"home",
				],
				[
					"unrelated",
					"stone",
					0,
					"remote",
				],
			] as const)
				yield* spawnItemFx({
					id,
					itemUid: itemId,
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: space,
						}),
						position: {
							x,
							y: 0,
						},
					},
				});
			yield* autofillLineInputFx({
				ownerItemId: "owner",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
				inputIndex: 0,
			});
			const admitted = yield* readRuntimeFx();
			const owner = admitted.items.find(({ id }) => id === "owner")!;
			const portal = admitted.items.find(({ id }) => id === "portal")!;
			yield* applyReceiveItemsFx({
				sourceItemId: owner.id,
				sourceRevision: owner.revision,
				targetItemId: portal.id,
				targetRevision: portal.revision,
			});
			const transported = yield* readRuntimeFx();
			yield* assertRuntimeFx({
				runtime: transported,
			});
			const transition = yield* resetSpaceRuntimeFx({
				runtime: transported,
				space: readSpaceInstanceIdFn({
					spaceUid: "room-7",
				}),
				spaceUid: "empty",
			});
			yield* assertRuntimeFx({
				runtime: transition.runtime,
			});
			return {
				admitted,
				transported,
				after: transition.runtime,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const admitted = result.admitted.items.filter((item) => item.location.scope === "delivery");
	expect(admitted).toHaveLength(3);
	expect(result.transported.items.find(({ id }) => id === "owner")).toMatchObject({
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "room-7",
			}),
		},
	});
	for (const material of admitted) {
		expect(result.transported.items.find(({ id }) => id === material.id)).toMatchObject({
			location: {
				scope: "delivery",
				phase: "outbound",
				origin: {
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
				},
				target: {
					ownerItemId: "owner",
				},
			},
		});
		expect(result.after.items.find(({ id }) => id === material.id)).toMatchObject({
			item: material.item,
			location: {
				scope: "delivery",
				phase: "returning",
				origin: {
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
				},
				returnFrom: {
					space: readSpaceInstanceIdFn({
						spaceUid: "room-7",
					}),
				},
			},
		});
	}
	expect(result.after.items.some(({ id }) => id === "owner")).toBe(false);
	for (const id of [
		"portal",
		"unrelated",
	])
		expect(result.after.items.find((item) => item.id === id)).toEqual(
			result.transported.items.find((item) => item.id === id),
		);
});
