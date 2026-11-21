import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
} from "~test/production-input/support/inputRuntimeTestConfig";

const config = GameConfigSchema.parse({
	...inputRuntimeTestConfig,
	items: {
		...inputRuntimeTestConfig.items,
		[U.workshop]: {
			...inputRuntimeTestConfig.items[U.workshop],
			production: {
				lines: [
					{
						...inputRuntimeTestConfig.items[U.workshop].production!.lines[0],
						input: [
							{
								type: "materials",
								quantity: Number.MAX_SAFE_INTEGER,
								query: {
									distance: "far",
									selector: {
										type: "any",
									},
								},
							},
						],
					},
				],
			},
		},
	},
	spaces: inputRuntimeTestConfig.spaces.map((space) =>
		space.uid === U.home
			? {
					...space,
					board: [
						{
							itemUid: U.workshop,
							x: 0,
							y: 0,
						},
						...Array.from(
							{
								length: 6,
							},
							(_, index) => ({
								itemUid: U.water,
								x: (index + 1) % 5,
								y: Math.floor((index + 1) / 5),
							}),
						),
					],
				}
			: space,
	),
});

it("refuses a maximal material quantity from finite stock without allocating by quantity or changing the World", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(config),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn(),
					owner = before.state.items.find(({ itemUid }) => itemUid === U.workshop);
				if (owner === undefined) throw new Error("Quantity fixture lost its owner.");
				const reply = engine.commandFn({
					op: "production.start",
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: owner.id,
						productionUid: U.build,
					},
				});
				expect(reply.outcome).toEqual({
					kind: "error",
					error: [
						EngineErrorCode.LineRunUnavailableError,
						[
							Skb2.FailureField.ownerItemId,
							owner.id,
						],
						[
							Skb2.FailureField.productionUid,
							U.build,
						],
						[
							Skb2.FailureField.reason,
							"input-unavailable",
						],
						[
							Skb2.FailureField.inputIndex,
							0,
						],
					],
				});
				expect(reply.identityCursor).toBe(before.identityCursor);
				expect(engine.readCheckpointFn()).toEqual(before);
				expect(
					z
						.object({
							value: z.object({
								lines: z.tuple([
									z.object({
										inputs: z.tuple([
											z.object({
												availableQuantity: z.number(),
												ready: z.boolean(),
											}),
										]),
									}),
								]),
							}),
						})
						.parse(
							engine.binding.decodeFn(
								engine.engine.query(
									engine.binding.encodeFn({
										op: Skb2.Query["studio.productionStatus"],
										payload: {
											ownerItemId: owner.id,
										},
									}),
								),
							),
						).value.lines[0].inputs[0],
				).toEqual({
					availableQuantity: 6,
					ready: false,
				});
			}),
		),
	);
});
