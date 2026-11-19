import { prepareGameSourceProvenanceFn } from "~/game-config-diagnostic/fn/prepareGameSourceProvenanceFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";

import type { GameSourceProvenanceSchema } from "~/game-config-diagnostic/schema/GameSourceProvenanceSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { validatePreparedGameConfigFx } from "./validatePreparedGameConfigFx";

export namespace validateGameConfigFx {
	export interface Props {
		config: GameConfigSchema.Type;
		provenance: GameSourceProvenanceSchema.Type;
	}
}

/** Detaches canonical input before running the complete semantic validation. */
export const validateGameConfigFx = Effect.fn("validateGameConfigFx")(function* ({
	config,
	provenance,
}: validateGameConfigFx.Props) {
	return yield* validatePreparedGameConfigFx({
		config: prepareGameConfigFn(config),
		provenance: prepareGameSourceProvenanceFn(provenance),
	});
});
