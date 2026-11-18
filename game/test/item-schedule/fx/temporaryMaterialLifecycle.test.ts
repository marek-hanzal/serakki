import { z } from "zod";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	TemporaryMaterialTestUids as U,
	createTemporaryMaterialLifecycleTestConfig,
} from "./temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";

it("retires near-expiry Board material at start and finishes hydrated paid work without lifetime outcomes", async () => {
	const config = createTemporaryMaterialLifecycleTestConfig(400);
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Lifetime fixture lost its home.");
	home.board = [
		{
			itemUid: U.owner,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.temporary,
			x: 1,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const prepared = prepareGameConfigFn(config);
				const initial = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					initial.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				expect(
					initial.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 5,
						},
					}).outcome.kind,
				).toBe("ok");
				const before = initial.readCheckpointFn();
				const material = before.state.items.find(({ itemUid }) => itemUid === U.temporary);
				const owner = before.state.items.find(({ itemUid }) => itemUid === U.owner);
				if (material === undefined || owner === undefined)
					throw new Error("Lifetime participants are absent.");
				expect(material.schedule?.[U.phase].remainingMs).toBe(100);
				expect(
					initial.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
						},
					}).outcome.kind,
				).toBe("ok");
				const paid = initial.readCheckpointFn();
				expect(paid.state.items.some(({ id }) => id === material.id)).toBe(false);
				const restored = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: paid,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(paid);
				const reply = restored.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 4,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				const final = restored.readCheckpointFn();
				expect(final.state.jobs).toEqual([]);
				expect(final.state.items.some(({ itemUid }) => itemUid === U.product)).toBe(true);
				expect(
					final.state.items.some(
						({ itemUid }) => itemUid === U.residue || itemUid === U.temporary,
					),
				).toBe(false);
				expect(
					eventTagsFn(reply.events).filter(({ type }) => type === "job:completed"),
				).toHaveLength(1);
				expect(eventTagsFn(reply.events).some(({ type }) => type === "job:aborted")).toBe(
					false,
				);
				expect(before.state.items.find(({ id }) => id === material.id)).toEqual(material);
			}),
		),
	);
});

it("rolls back a blocked interval while Production keeps earning time", async () => {
	const config = createTemporaryMaterialLifecycleTestConfig();
	config.items[U.owner].production!.lines[0].input = [];
	config.items[U.temporary].interval = [
		...(config.items[U.temporary].interval ?? []).filter((timer) => timer.uid !== U.phase),
		{
			uid: U.phase,
			type: "sequence",
			intervalMs: 600,
			outcome: [
				{
					type: "remove",
				},
				{
					type: "item",
					subject: "item",
					itemUid: U.residue,
					placement: "drop",
					quantity: {
						min: 2,
						max: 2,
					},
				},
			],
		},
	];
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Lifetime fixture lost its home.");
	home.board = [
		{
			itemUid: U.owner,
			x: 0,
			y: 0,
		},
		{
			itemUid: U.temporary,
			x: 1,
			y: 0,
		},
		{
			itemUid: U.blocker,
			x: 2,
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
				const owner = initial.state.items.find(({ itemUid }) => itemUid === U.owner);
				const material = initial.state.items.find(({ itemUid }) => itemUid === U.temporary);
				if (owner === undefined || material === undefined)
					throw new Error("Lifetime participants are absent.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 6,
						},
					}).outcome.kind,
				).toBe("ok");
				const blocked = engine.readCheckpointFn();
				expect(blocked.state.jobs).toMatchObject([
					{
						remainingMs: 400,
					},
				]);
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 2,
						},
					}).outcome.kind,
				).toBe("ok");
				const later = engine.readCheckpointFn();
				expect(later.state.jobs).toMatchObject([
					{
						remainingMs: 200,
					},
				]);
				expect(later.state.items.find(({ id }) => id === material.id)?.schedule).toEqual({
					[U.phase]: {
						remainingMs: 400,
					},
				});
				expect(later.state.items.some(({ itemUid }) => itemUid === U.residue)).toBe(false);
				expect(blocked.state.items.find(({ id }) => id === material.id)?.schedule).toEqual({
					[U.phase]: {
						remainingMs: 600,
					},
				});
			}),
		),
	);
});

function eventTagsFn(events: readonly unknown[]) {
	return z
		.array(
			z
				.object({
					type: z.string(),
				})
				.catchall(z.unknown()),
		)
		.parse(events);
}
