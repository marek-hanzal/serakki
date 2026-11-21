import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { syntheticGameConfig } from "~test/game-config/support/syntheticConfig";

it.effect("keeps a missing maximum Item UID as a coded admission refusal", () =>
	Effect.gen(function* () {
		const itemUid = 0xffffffff;
		const fixture = yield* createStartedEngineFixtureFx({
			config: prepareGameConfigFn(syntheticGameConfig),
		});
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
					Skb3.FailureField.itemUid,
					itemUid,
				],
			],
		});
		expect(reply.events).toEqual([]);
		expect(fixture.readCheckpointFn()).toEqual(before);
	}),
);
