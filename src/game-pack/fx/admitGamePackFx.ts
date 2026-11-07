import { Effect } from "effect";
import type { GamePackSchema } from "../schema/GamePackSchema";
import { readSerakkiVersionIncompatibilityFn } from "~/application-version/fn/readSerakkiVersionIncompatibilityFn";
import { validatePreparedGameConfigFx } from "~/game-config-validation/fx/validatePreparedGameConfigFx";
import { validateGameResourcesFn } from "~/game-config-validation/fn/validateGameResourcesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";

/** Compiled input retains canonical semantic admission without reading Studio sources. */
export const admitGamePackFx = Effect.fn("admitGamePackFx")(function* (pack: GamePackSchema.Type) {
	const incompatibility = readSerakkiVersionIncompatibilityFn("Game", pack.serakki);
	if (incompatibility !== undefined) return yield* Effect.fail(incompatibility);
	const config = prepareGameConfigFn(pack.config);
	const provenance = prepareGameSourceProvenanceFn({
		items: {},
	});
	const diagnostics = [
		...(yield* validatePreparedGameConfigFx({
			config,
			provenance,
		})),
		...validateGameResourcesFn({
			config,
			provenance,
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
