import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	BlueprintTestUids as U,
	blueprintConfig,
} from "./completeJobTransitionFx.blueprint.test/config";

it("rolls back the target when a by-product cannot be placed", async () => {
	const authored = structuredClone(blueprintConfig);
	const home = authored.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Blueprint fixture lost its home.");
	home.board = [
		{
			itemUid: U.blueprint,
			x: 0,
			y: 0,
		},
		...[
			[
				1,
				0,
			],
			[
				2,
				0,
			],
			[
				0,
				1,
			],
			[
				1,
				1,
			],
		].map(([x, y]) => ({
			itemUid: U.blocker,
			x,
			y,
		})),
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(authored),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const owner = initial.state.items.find(({ itemUid }) => itemUid === U.blueprint);
				if (owner === undefined) throw new Error("Blueprint fixture lost its owner.");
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
				const before = engine.readCheckpointFn();
				const reply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 2,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				expect(reply.events).toEqual([]);
				const blocked = engine.readCheckpointFn();
				expect(blocked.state.items).toEqual(before.state.items);
				expect(blocked.state.jobs).toMatchObject([
					{
						ownerItemId: owner.id,
						remainingMs: 0,
					},
				]);
			}),
		),
	);
});
