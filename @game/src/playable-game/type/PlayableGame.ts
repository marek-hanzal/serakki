import type { Effect } from "effect";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";

/** A remote game plus its exact host catalog/media lifetime; canonical execution remains in its Worker. */
export interface PlayableGame extends Omit<GameWorkerClient, "closeFn"> {
	readonly diagnosticSessionId?: string;
	readonly config: GameConfig;
	readonly resources: ReadonlyArray<{
		readonly uid: number;
		readonly type: ResourceTypeSchema.Type;
	}>;
	readonly getResourceUrlFn: (resourceUid: number) => MediaUrl;
	/** Host aggregate closure joins its accepted workflows, worker writes and media ownership. */
	readonly disposeFx: Effect.Effect<void, unknown>;
	readonly disposeWithoutSaveFx: Effect.Effect<void, unknown>;
}
