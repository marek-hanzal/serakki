import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";

/** Refreshes the authoritative GameDirectory catalog, including files copied in by hand. */
export const refreshGameDirectoryCatalogAtom = RendererCommandRuntime.fn(
	(_void: void) =>
		Effect.gen(function* () {
			const catalog = yield* GameDirectoryCatalog;
			return yield* catalog.refreshFx;
		}),
	{
		concurrent: true,
	},
);
