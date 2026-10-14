import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";

/**
 * Removes one package through the authoritative GameDirectory catalog owner.
 * The catalog Semaphore owns ordering; concurrent mode prevents Atom from cancelling an earlier removal.
 */
export const removeGameDirectoryAtom = RendererCommandRuntime.fn(
	(packageId: string) =>
		Effect.gen(function* () {
			const catalog = yield* GameDirectoryCatalog;
			return yield* catalog.removeFx(packageId);
		}),
	{
		concurrent: true,
	},
);
