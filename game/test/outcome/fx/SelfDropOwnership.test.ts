import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { readEngineAdmissionFx } from "~test/engine-worker/support/readEngineAdmissionFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import {
	configFn,
	nestedConfigFn,
	NavigationTestUids as N,
} from "./SelfDropOwnership.test/fixture";
import { SettlementTestUids as U } from "./OutcomeSettlement.test/fixture";
const setupFx = Effect.fn(function* (nested = false) {
	const config = nested ? nestedConfigFn() : configFn();
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Self Drop fixture lost its home.");
	home.board = [
		{
			itemUid: U.owner,
			x: 0,
			y: 0,
		},
		...(nested
			? []
			: [
					{
						itemUid: U.owner,
						x: 1,
						y: 0,
					},
				]),
	];
	const prepared = prepareGameConfigFn(config);
	const engine = yield* createEngineFixtureFx({
		config: prepared,
	});
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const initial = engine.readCheckpointFn();
	const actor = initial.state.items[0];
	if (actor === undefined) throw new Error("Self Drop fixture lost its actor.");
	const startFn = (ownerItemId: number, productionUid: number) =>
		expect(
			engine.commandFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId,
					productionUid,
				},
			}).outcome.kind,
		).toBe("ok");
	const stepFn = () => {
		const reply = engine.commandFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
			},
		});
		expect(reply.outcome.kind).toBe("ok");
		return z
			.array(
				z
					.object({
						type: z.string(),
					})
					.catchall(z.unknown()),
			)
			.parse(reply.events);
	};
	const navigateFn = (ownerItemId: number, productionUid: number) => {
		startFn(ownerItemId, productionUid);
		stepFn();
		return engine.readCheckpointFn();
	};
	return {
		engine,
		initial,
		actor,
		startFn,
		stepFn,
		navigateFn,
		prepared,
	};
});
it("blocks Previous Self Drop into its own room while retaining ready work and allowing a different owner", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, initial, actor, startFn, stepFn, navigateFn, prepared } =
					yield* setupFx();
				navigateFn(actor.id, N.visitRoom);
				const before = navigateFn(actor.id, N.returnHome);
				const room = before.state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === actor.id && creatingDef === U.room2,
				);
				const guest = initial.state.items[1];
				if (room === undefined || guest === undefined)
					throw new Error("Self Drop fixture lost its room or guest.");
				expect(before.state.previousSpace).toBe(room.id);
				startFn(actor.id, U.run);
				const events = stepFn();
				const blocked = engine.readCheckpointFn();
				expect(blocked.state.items.find(({ id }) => id === actor.id)).toEqual(
					before.state.items.find(({ id }) => id === actor.id),
				);
				expect(blocked.state.jobs).toMatchObject([
					{
						ownerItemId: actor.id,
						remainingMs: 0,
					},
				]);
				expect(
					events.some(({ type }) => type === "item:placed" || type === "job:completed"),
				).toBe(false);
				stepFn();
				expect(engine.readCheckpointFn().state.jobs).toEqual(blocked.state.jobs);
				startFn(guest.id, U.run);
				stepFn();
				const legal = engine.readCheckpointFn();
				expect(legal.state.items.find(({ id }) => id === guest.id)?.location.space).toBe(
					room.id,
				);
				expect(legal.state.items.find(({ id }) => id === actor.id)).toEqual(
					before.state.items.find(({ id }) => id === actor.id),
				);
				const restored = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: legal,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(legal);
			}),
		),
	);
});
it("blocks Previous Self Drop into a nested owned room and rejects the resulting cycle on load", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, actor, initial, startFn, stepFn, navigateFn, prepared } =
					yield* setupFx(true);
				const outer = navigateFn(actor.id, N.visitRoom);
				const nested = outer.state.items.find(
					({ location }) => location.space === outer.state.currentSpace,
				);
				if (nested === undefined)
					throw new Error("Self Drop fixture lost its nested owner.");
				const inner = navigateFn(nested.id, N.visitRoom);
				const inside = inner.state.items.find(
					({ location }) => location.space === inner.state.currentSpace,
				);
				if (inside === undefined)
					throw new Error("Self Drop fixture lost its inner owner.");
				const before = navigateFn(inside.id, N.returnHome);
				expect(before.state.currentSpace).toBe(initial.state.currentSpace);
				expect(before.state.previousSpace).toBe(inner.state.currentSpace);
				startFn(actor.id, U.run);
				const events = stepFn();
				const blocked = engine.readCheckpointFn();
				expect(blocked.state.items.find(({ id }) => id === actor.id)).toEqual(
					before.state.items.find(({ id }) => id === actor.id),
				);
				expect(blocked.state.jobs).toMatchObject([
					{
						ownerItemId: actor.id,
						remainingMs: 0,
					},
				]);
				expect(
					events.some(({ type }) => type === "item:placed" || type === "job:completed"),
				).toBe(false);
				const cyclic = {
					...before,
					state: {
						...before.state,
						items: before.state.items.map((item) =>
							item.id === actor.id
								? {
										...item,
										location: {
											space: inner.state.currentSpace,
											position: {
												x: 1,
												y: 0,
											},
										},
									}
								: item,
						),
					},
				};
				const admission = yield* readEngineAdmissionFx({
					config: prepared,
					checkpoint: cyclic,
				});
				expect(Result.isFailure(admission)).toBe(true);
				if (Result.isFailure(admission))
					expect(admission.failure).toEqual({
						code: EngineErrorCode.InvalidRuntime,
					});
			}),
		),
	);
});
