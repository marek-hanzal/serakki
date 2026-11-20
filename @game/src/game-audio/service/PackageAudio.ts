import { Context, type Effect } from "effect";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import type { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";

/**
 * Native document playback retains its own package media independently of any Game session.
 * A handoff already fading finishes before the latest selection applies, and superseded loads cannot take over.
 * Opening My Games alone does not retire the mixer.
 */
export interface PackageAudio {
	readonly selectFx: (packageId: string | null) => Effect.Effect<void, unknown>;
	readonly acquireFx: (
		identity: Pick<GameDirectoryDescriptor, "packageId" | "contentHash">,
	) => Effect.Effect<createGameAudioRuntimeFx.Result, unknown>;
}

export const PackageAudio = Context.Service<PackageAudio>("PackageAudio");
