import { Effect } from "effect";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { readSerakkiVersionIncompatibilityFn } from "~/release/fn/readSerakkiVersionIncompatibilityFn";

interface Props {
	readonly url: string;
	readonly expectedProjectId: string;
}

/**
 * Reads the site's build-time game pack. The pack shares the origin and deploy of the script that
 * reads it, so a byte check here could not detect a changed host; the schema types it for the game.
 */
export const readGamePackFx = Effect.fn("readGamePackFx")(({ url, expectedProjectId }: Props) =>
	Effect.tryPromise(async (signal) => {
		const response = await fetch(url, {
			signal: AbortSignal.any([
				signal,
				AbortSignal.timeout(10_000),
			]),
		});
		if (!response.ok) {
			await response.body?.cancel();
			throw new Error("The game pack is unavailable.");
		}
		const pack = GamePackSchema.parse(await response.json());
		if (pack.projectId !== expectedProjectId)
			throw new Error("The game pack belongs to a different project.");
		return pack;
	}).pipe(
		Effect.tap((pack) => {
			const incompatibility = readSerakkiVersionIncompatibilityFn("Game", pack.serakki);
			return incompatibility === undefined ? Effect.void : Effect.fail(incompatibility);
		}),
	),
);
