import { TemporaryTestUids as U } from "~test/item-schedule/fx/temporaryLifetime.test/createTemporaryLifetimeTestConfig";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createConfig, type OutputPath } from "./conditionalOutputReplay.test/fixture";

const run = async (path: OutputPath, steps: readonly number[], markerDuration = 400) => {
	const authored = createConfig(path, markerDuration);
	const home = authored.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Conditional replay fixture lost its home.");
	home.board = [
		U.temporaryPlain,
		path === "expiry" ? U.temporaryOutput : U.producer,
	].map((itemUid, x) => ({
		itemUid,
		x,
		y: 0,
	}));
	return Effect.runPromise(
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
				if (path !== "expiry") {
					const owner = engine
						.readCheckpointFn()
						.state.items.find(({ itemUid }) => itemUid === U.producer);
					if (owner === undefined)
						throw new Error("Conditional replay fixture lost its producer.");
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
				}
				for (const elapsedMs of steps)
					expect(
						engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps: elapsedMs / 100,
							},
						}).outcome.kind,
					).toBe("ok");
				return engine
					.readCheckpointFn()
					.state.items.map(({ itemUid }) => itemUid)
					.sort((a, b) => a - b);
			}),
		),
	);
};

it.each<OutputPath>([
	"expiry",
	"line",
])("%s outcome conditions see earlier fixed steps regardless of Tick batching", async (path) => {
	const split = await run(
		path,
		[
			500,
			200,
		],
	);
	expect(split).toContain(U.result);
	expect(
		await run(
			path,
			[
				700,
			],
		),
	).toEqual(split);
});

it("a later one-shot Lifetime attempt sees an earlier Lifetime output", async () => {
	expect(
		await run(
			"expiry",
			[
				700,
			],
			500,
		),
	).toEqual([
		U.blocker,
		U.result,
	]);
});
