import { Effect } from "effect";
import { readBoardGeometryFx } from "~/game-runtime/fx/readBoardGeometryFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** Explicit destinations start nearest-free placement at their actual geometry center. */
export const resolveSpaceDropOriginFx = Effect.fn("resolveSpaceDropOriginFx")(function* ({
	space,
	runtime,
}: {
	readonly space: BoardLocationSchema.Type["space"];
	readonly runtime: RuntimeSchema.Type;
}) {
	const size = yield* readBoardGeometryFx({
		runtime,
		space,
	});
	return {
		scope: "board",
		space,
		position: {
			x: Math.floor(size.width / 2),
			y: Math.floor(size.height / 2),
		},
	} satisfies BoardLocationSchema.Type;
});
