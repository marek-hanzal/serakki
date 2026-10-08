import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";

/** Refreshes the authoritative Serapack catalog, including files copied in by hand. */
export const refreshSerapackCatalogAtom = RendererCommandRuntime.fn(
	(_void: void) =>
		Effect.gen(function* () {
			const catalog = yield* SerapackCatalog;
			return yield* catalog.refreshFx;
		}),
	{
		concurrent: true,
	},
);
