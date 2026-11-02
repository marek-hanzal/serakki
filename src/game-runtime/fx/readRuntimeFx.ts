import { Effect } from "effect";

import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";

/**
 * Reads the current immutable runtime snapshot.
 */
export const readRuntimeFx = () => Effect.flatMap(RuntimeFx, (runtime) => runtime.read);
