import { Effect } from "effect";
import type { GamePackSchema } from "../schema/GamePackSchema";
import { readSerakkiVersionIncompatibilityFn } from "~/application-version/fn/readSerakkiVersionIncompatibilityFn";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { validateGameResourcesFn } from "~/game-config-validation/fn/validateGameResourcesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";

/** Compiled input retains canonical semantic admission without reading Editor sources. */
export const admitGamePackFx = Effect.fn("admitGamePackFx")(function* (pack: GamePackSchema.Type) {
	const incompatibility = readSerakkiVersionIncompatibilityFn("Game", pack.serakki);
	if (incompatibility !== undefined) return yield* Effect.fail(incompatibility);
	const provenance = {
		items: {},
	};
	const diagnostics = [
		...(yield* validateGameConfigFx({
			config: pack.config,
			provenance,
		})),
		...validateGameResourcesFn({
			config: prepareGameConfigFn(pack.config),
			provenance: prepareGameSourceProvenanceFn(provenance),
			resources: pack.resources.map((resource) => ({
				...resource,
				path: readGameResourcePathFn(resource),
			})),
		}),
	];
	const errors = diagnostics.filter(({ severity }) => severity === "error");
	if (errors.length > 0)
		return yield* Effect.fail(
			new GameValidationError({
				diagnostics: errors,
			}),
		);
	return diagnostics;
});
