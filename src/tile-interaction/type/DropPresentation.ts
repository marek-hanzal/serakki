import type { Effect } from "effect";

export interface DropPresentation {
	readonly beginFx: (sourceActorId: string) => Effect.Effect<number, never, never>;
	readonly settleFx: (generation: number) => Effect.Effect<void, never, never>;
	readonly isPendingActorFx: (actorId: string) => Effect.Effect<boolean, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
