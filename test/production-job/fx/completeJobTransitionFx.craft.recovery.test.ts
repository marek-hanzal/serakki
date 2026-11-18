import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	CraftTestUids as U,
	craftCompletionConfig,
} from "./completeJobTransitionFx.craft.test/config";

it("keeps the owner and its job when completion output cannot fit", async () => {
	const authored = structuredClone(craftCompletionConfig);
	const home = authored.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Craft recovery fixture lost its home.");
	home.board = [
		{
			itemUid: U.random,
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
			[
				2,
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
				const owner = engine
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.random);
				if (owner === undefined) throw new Error("Craft recovery fixture lost its owner.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.randomLine,
						},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 2,
						},
					}).outcome.kind,
				).toBe("ok");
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
