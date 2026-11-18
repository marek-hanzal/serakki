import { Context, type Effect } from "effect";
import type { Game } from "~/installed-game/type/Game";

/** Creates fresh installed Game owners with the host-selected storage and runtime services. */
export interface InstalledGameFactory {
	readonly createFx: (packageId: string) => Effect.Effect<Game, unknown, never>;
}

export const InstalledGameFactory = Context.Service<InstalledGameFactory>("InstalledGameFactory");
