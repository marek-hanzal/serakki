import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { exactDropCommandFn } from "~test/item-apply-receive/support/createInteractionTestConfig";
import {
	inputRuntimeTestConfig,
	InputTestUids as U,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

it("preserves independent local Board materials after a transported producer is erased in another Space", () => {
	const portalUid = 104;
	const emptyUid = 206;
	const config = GameConfigSchema.parse({
		...inputRuntimeTestConfig,
		spaces: [
			...inputRuntimeTestConfig.spaces,
			{
				atmosphereUid: U.atmosphere,
				uid: emptyUid,
				title: "Empty",
				width: 2,
				height: 1,
				board: [],
			},
		],
		items: {
			...inputRuntimeTestConfig.items,
			[portalUid]: {
				...inputRuntimeTestConfig.items[U.stone],
				...timeConditions({
					daytime: 1301,
					daytimeRuleSet: 1302,
					nighttime: 1303,
					nighttimeRuleSet: 1304,
				}),
				uid: portalUid,
				interactions: [
					{
						uid: 602,
						on: "receive",
						selector: {
							type: "any",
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
													type: "item",
													subject: "self",
													placement: "drop",
													destination: {
														type: "space",
														spaceUid: U.room7,
													},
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
			const owner = yield* spawnItemFx({
				itemUid: U.workshop,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			});
			for (let x = 1; x <= 3; x++)
				yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x,
						y: 0,
					},
				});
			const portal = yield* spawnItemFx({
				itemUid: portalUid,
				spaceUid: U.home,
				position: {
					x: 4,
					y: 0,
				},
			});
			const unrelated = yield* spawnItemFx({
				itemUid: U.stone,
				spaceUid: U.remote,
				position: {
					x: 0,
					y: 0,
				},
			});
			const admitted = yield* readRuntimeFx();
			const drop = yield* dropItemFx(
				exactDropCommandFn(
					admitted.items.find(({ id }) => id === owner.id)!,
					admitted.items.find(({ id }) => id === portal.id)!,
				),
			);
			expect(drop.kind).toBe("interaction");
			const transported = yield* readRuntimeFx();
			yield* assertRuntimeFx({
				runtime: transported,
			});
			const room = readSpaceInstanceIdFn({
				spaces: transported.spaces,
				spaceUid: U.room7,
			});
			if (room === undefined)
				throw new Error("Expected the transported producer's initialized room");
			const transition = yield* modifyRuntimeFx((canonical) =>
				Effect.gen(function* () {
					const transition = yield* resetSpaceRuntimeFx({
						runtime: transported,
						space: room,
						spaceUid: emptyUid,
					});
					return [
						transition,
						canonical,
						[],
					] as const;
				}),
			);
			yield* assertRuntimeFx({
				runtime: transition.runtime,
			});
			return {
				owner,
				portal,
				unrelated,
				room,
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
	const admitted = result.admitted.items.filter((item) => item.item.uid === U.water);
	expect(admitted).toHaveLength(3);
	expect(result.transported.items.find(({ id }) => id === result.owner.id)).toMatchObject({
		location: {
			space: result.room,
		},
	});
	for (const material of admitted) {
		expect(result.transported.items.find(({ id }) => id === material.id)).toBe(material);
		expect(result.after.items.find(({ id }) => id === material.id)).toBe(material);
	}
	expect(result.after.items.some(({ id }) => id === result.owner.id)).toBe(false);
	for (const item of [
		result.portal,
		result.unrelated,
	])
		expect(result.after.items.find(({ id }) => id === item.id)).toEqual(
			result.transported.items.find(({ id }) => id === item.id),
		);
});
