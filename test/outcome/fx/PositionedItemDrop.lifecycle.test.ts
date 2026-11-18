import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { timeConditions } from "~test/condition/support/timeConditions";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { configFn, dropFn, untargetedDropFn, tableFn } from "./PositionedItemDrop.test/fixture";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
it("preserves a working target while positioned output and independent work finish in the same step", async () => {
	const base = configFn();
	const send = ProductionLineSchema.parse({
		runtimeMs: 100,
		uid: 601,
		title: "Send",
		input: [],
		outcome: tableFn([
			dropFn(),
		]),
	});
	const work = ProductionLineSchema.parse({
		outcome: {
			type: "sequence",
			outcome: [],
		},
		runtimeMs: 100,
		uid: 602,
		title: "Work",
		input: [],
	});
	const independent = ProductionLineSchema.parse({
		...send,
		uid: 603,
		outcome: tableFn([
			{
				...untargetedDropFn(1, U.home),
				itemUid: U.output,
			},
		]),
	});
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[U.source]: {
				...base.items[U.source],
				...timeConditions({
					daytime: 1101,
					daytimeRuleSet: 1102,
					nighttime: 1103,
					nighttimeRuleSet: 1104,
				}),
				production: {
					lines: [
						{
							...send,
							uid: 601,
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
			[U.target]: {
				...base.items[U.target],
				...timeConditions({
					daytime: 1111,
					daytimeRuleSet: 1112,
					nighttime: 1113,
					nighttimeRuleSet: 1114,
				}),
				production: {
					lines: [
						{
							...work,
							uid: 602,
							runtimeMs: 1000,
							ui: "default",
						},
					],
				},
			},
			[U.blocker]: {
				...base.items[U.blocker],
				...timeConditions({
					daytime: 1121,
					daytimeRuleSet: 1122,
					nighttime: 1123,
					nighttimeRuleSet: 1124,
				}),
				production: {
					lines: [
						{
							...independent,
							uid: 603,
							runtimeMs: 100,
							ui: "default",
						},
					],
				},
			},
		},
	});
	config.start.initialSpaceUids = [
		U.home,
		U.remote,
	];
	const home = config.spaces.find(({ uid }) => uid === U.home),
		remote = config.spaces.find(({ uid }) => uid === U.remote);
	if (home === undefined || remote === undefined)
		throw new Error("Positioned work fixture lost its Boards.");
	home.board = [
		{
			itemUid: U.source,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.blocker,
			x: 2,
			y: 0,
		},
	];
	remote.board = [
		{
			itemUid: U.target,
			x: 1,
			y: 0,
		},
	];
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
				const initial = engine.readCheckpointFn();
				for (const [itemUid, productionUid] of [
					[
						U.target,
						602,
					],
					[
						U.source,
						601,
					],
					[
						U.blocker,
						603,
					],
				]) {
					const owner = initial.state.items.find((item) => item.itemUid === itemUid);
					if (owner === undefined)
						throw new Error("Positioned work fixture lost an owner.");
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid,
							},
						}).outcome.kind,
					).toBe("ok");
				}
				const reply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				const { state } = engine.readCheckpointFn();
				const target = initial.state.items.find(({ itemUid }) => itemUid === U.target);
				expect(state.jobs).toMatchObject([
					{
						ownerItemId: target?.id,
						productionUid: 602,
						remainingMs: 900,
					},
				]);
				expect(state.items.find(({ id }) => id === target?.id)).toEqual(target);
				expect(state.items.filter(({ itemUid }) => itemUid === U.source)).toHaveLength(2);
				expect(state.items.some(({ itemUid }) => itemUid === U.result)).toBe(false);
				expect(state.items.some(({ itemUid }) => itemUid === U.output)).toBe(true);
				expect(
					z
						.array(
							z
								.object({
									type: z.string(),
								})
								.catchall(z.unknown()),
						)
						.parse(reply.events)
						.filter(({ type }) => type === "job:aborted" || type === "item:interacted"),
				).toEqual([]);
			}),
		),
	);
});
