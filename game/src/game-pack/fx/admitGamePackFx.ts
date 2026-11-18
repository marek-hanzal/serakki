import { Effect } from "effect";
import type { GamePackSchema } from "../schema/GamePackSchema";
import { readSerakkiVersionIncompatibilityFn } from "~/application-version/fn/readSerakkiVersionIncompatibilityFn";
import { validatePreparedGameConfigFx } from "~/game-config-validation/fx/validatePreparedGameConfigFx";
import { validateGameResourcesFn } from "~/game-config-validation/fn/validateGameResourcesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readPortableProjectFileCollisionFn } from "~/project-authoring/fn/readPortableProjectFileCollisionFn";

/** Compiled input retains canonical semantic admission without reading Studio sources. */
export const admitGamePackFx = Effect.fn("admitGamePackFx")(function* (pack: GamePackSchema.Type) {
	const incompatibility = readSerakkiVersionIncompatibilityFn("Game", pack.serakki);
	if (incompatibility !== undefined) return yield* Effect.fail(incompatibility);
	const config = prepareGameConfigFn(pack.config, "compiled");
	const provenance = prepareGameSourceProvenanceFn({
		items: {},
	});
	const resources = pack.resources.map((resource) => ({
		...resource,
		path: readGameResourcePathFn(resource),
	}));
	const diagnostics = [
		...(yield* validatePreparedGameConfigFx({
			config,
			provenance,
		})),
		...validateGameResourcesFn({
			config,
			provenance,
			resources,
		}),
	];
	const paths = resources.map(({ path }) => path);
	const collision = readPortableProjectFileCollisionFn(paths);
	if (collision !== undefined)
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			issueCode: "resource-path-collision",
			path: [
				"resources",
				paths.indexOf(collision.target, paths.indexOf(collision.previous) + 1),
				"uid",
			],
			message: `Pack resources map to colliding portable file names (${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)}).`,
		});
	const errors = diagnostics.filter(({ severity }) => severity === "error");
	if (errors.length > 0)
		return yield* Effect.fail(
			new GameValidationError({
				diagnostics: errors,
			}),
		);
	return diagnostics;
});
