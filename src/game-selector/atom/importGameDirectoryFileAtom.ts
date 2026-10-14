import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";

/**
 * Imports one file through the authoritative GameDirectory catalog owner.
 * The catalog Semaphore owns ordering; concurrent mode prevents Atom from cancelling an earlier import.
 */
export const importGameDirectoryFileAtom = RendererCommandRuntime.fn(
	(sourcePath: string) =>
		Effect.gen(function* () {
			const catalog = yield* GameDirectoryCatalog;
			return yield* catalog.importFileFx(sourcePath);
		}),
	{
		concurrent: true,
	},
);
