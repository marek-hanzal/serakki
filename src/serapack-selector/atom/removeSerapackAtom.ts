import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";

/**
 * Removes one package through the authoritative Serapack catalog owner.
 * The catalog Semaphore owns ordering; concurrent mode prevents Atom from cancelling an earlier removal.
 */
export const removeSerapackAtom = RendererCommandRuntime.fn(
	(packageId: string) =>
		Effect.gen(function* () {
			const catalog = yield* SerapackCatalog;
			return yield* catalog.removeFx(packageId);
		}),
	{
		concurrent: true,
	},
);
