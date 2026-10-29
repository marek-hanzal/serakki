import { Effect } from "effect";
import { readGraphicsBackendFx } from "~/tile-rendering/fx/readGraphicsBackendFx";

/** Projects the Board's required-capability admission before Launcher startup. */
export const readGraphicsAvailabilityFx = Effect.fn("readGraphicsAvailabilityFx")(() =>
	readGraphicsBackendFx().pipe(Effect.map((backend) => backend !== undefined)),
);
