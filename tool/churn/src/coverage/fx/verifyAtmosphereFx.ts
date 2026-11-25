import assert from "node:assert/strict";
import { Effect } from "effect";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { GameClock } from "~/game-time/constant/GameClock";
import { Uids } from "../../world/constant/Uids";
import { AtmosphereProbe } from "../constant/AtmosphereProbe";

/** At midnight the probe must have read the target while the same handoff was still in flight. */
export const verifyAtmosphereFx = (state: CheckpointSchema.Type["state"], ticks: 1 | 2) =>
	Effect.sync(() => {
		const origin = state.spaces.find(({ creatingDef }) => creatingDef === Uids.coverageBoard);
		assert.ok(origin && origin.id !== state.currentSpace);
		assert.deepEqual(state.atmosphereBySpace, {
			[origin.id]: {
				atmosphereUid: Uids.clockAtmosphere,
				transition: {
					fromAtmosphereUid: Uids.atmosphere,
					durationMs: AtmosphereProbe.durationMs,
					elapsedMs: ticks * GameClock.MsPerStep,
				},
			},
		});
	});
