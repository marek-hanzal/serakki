import { Effect } from "effect";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { SerapackStorage } from "~/serapack-catalog/service/SerapackStorage";

/** Opens the user-owned Serapack directory through the renderer storage capability. */
export const openUserSerapackDirectoryAtom = RendererCommandRuntime.fn(
	(_void: void) =>
		Effect.yieldNow.pipe(
			Effect.andThen(SerapackStorage),
			Effect.flatMap((storage) => storage.openUserDirectoryFx),
		),
	{
		concurrent: true,
	},
);
