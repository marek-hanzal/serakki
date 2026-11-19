import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import {
	SyntheticConfigUids as U,
	syntheticGameConfig,
} from "~test/game-config/support/syntheticConfig";

describe("canonical catalog ownership", () => {
	it.each([
		999991,
		0xffffffff,
	])("keeps missing %s as a coded admission refusal", async (itemUid) => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fixture = yield* createEngineFixtureFx({
						config: prepareGameConfigFn(syntheticGameConfig),
					});
					expect(
						fixture.commandFn({
							op: "game.start",
							payload: {},
						}).outcome.kind,
					).toBe("ok");
					const before = fixture.readCheckpointFn();
					const reply = fixture.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid,
						},
					});
					expect(reply.outcome).toEqual({
						kind: "error",
						error: [
							EngineErrorCode.ItemNotFoundError,
							[
								Skb2.FailureField.itemUid,
								itemUid,
							],
						],
					});
					expect(reply.events).toEqual([]);
					expect(fixture.readCheckpointFn()).toEqual(before);
				}),
			),
		);
	});

	it("isolates catalogs with the same UID and detaches them from later authoring changes", async () => {
		const source = structuredClone(syntheticGameConfig);
		const first = prepareGameConfigFn(source);
		source.items[U.water].title = "Another loaded game";
		const second = prepareGameConfigFn(source);
		source.items[U.water].title = "Unsaved later edit";
		const one = first.itemById.get(U.water),
			two = second.itemById.get(U.water),
			again = first.itemById.get(U.water);
		if (one === undefined || two === undefined)
			throw new Error("Missing detached authored item.");
		expect(one.title).toBe("Water");
		expect(two.title).toBe("Another loaded game");
		expect(again).toBe(one);
		expect(one).not.toBe(two);
	});
});
