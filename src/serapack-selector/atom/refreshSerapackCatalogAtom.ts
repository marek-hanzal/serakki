import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";

/** Refreshes the authoritative Serapack catalog, including files copied in by hand. */
export const refreshSerapackCatalogAtom = RendererCommandRuntime.fn(
	(_void: void) =>
		Effect.gen(function* () {
			const catalog = yield* SerapackCatalog;
			// Preserve observable pending settlement for synchronous concurrent commands.
			yield* Effect.yieldNow;
			return yield* catalog.refreshFx;
		}),
	{
		concurrent: true,
	},
);
