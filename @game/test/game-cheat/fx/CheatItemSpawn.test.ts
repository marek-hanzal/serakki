import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createDropFixtureFx } from "~test/item-interaction/support/dropItemFixture";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";

describe("Item spawning", () => {
	it.effect(
		"uses ordinary nearest-free Drop from occupied, masked and outside anchors and rolls back a full Board",
		() =>
			Effect.gen(function* () {
				const config = createJobTestConfig();
				for (const space of config.spaces)
					space.mask = [
						{
							x: 3,
							y: 1,
						},
					];
				const fixture = yield* createDropFixtureFx(config),
					space = fixture.readCheckpointFn().state.currentSpace,
					locations = [
						{
							x: 2,
							y: 1,
						},
						{
							x: 2,
							y: 1,
						},
						{
							x: 3,
							y: 1,
						},
						{
							/* Rounding the Manhattan sum would put (4, 0) before the nearer (4, 1). */
							x: Number.MAX_SAFE_INTEGER,
							y: Number.MAX_SAFE_INTEGER - 1,
						},
					].map(
						(position) =>
							StateItemSchema.parse(
								fixture.resultFn(
									fixture.commandFn({
										op: "item.spawn",
										payload: {
											itemUid: U.water,
											origin: {
												space,
												position,
											},
										},
									}),
								),
							).location,
					);
				expect(locations).toEqual([
					{
						space,
						position: {
							x: 2,
							y: 1,
						},
					},
					{
						space,
						position: {
							x: 2,
							y: 0,
						},
					},
					{
						space,
						position: {
							x: 3,
							y: 0,
						},
					},
					{
						space,
						position: {
							x: 4,
							y: 1,
						},
					},
				]);
				for (let i = 0; i < 5; i++)
					fixture.resultFn(
						fixture.commandFn({
							op: "item.spawn",
							payload: {
								itemUid: U.water,
							},
						}),
					);
				const before = fixture.readCheckpointFn();
				expect(
					fixture.commandFn({
						op: "item.spawn",
						payload: {
							itemUid: U.water,
							origin: {
								space,
								position: {
									x: 2,
									y: 1,
								},
							},
						},
					}).outcome,
				).toMatchObject({
					kind: "error",
					error: [
						EngineErrorCode.PlacementUnavailableError,
						[
							Skb3.FailureField.reason,
							"board:full",
						],
					],
				});
				expect(fixture.readCheckpointFn()).toEqual(before);
			}),
	);
});
