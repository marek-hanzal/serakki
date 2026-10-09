import { Effect } from "effect";

import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { prepareGameSourceProvenanceFn } from "~/game-config-source/fn/prepareGameSourceProvenanceFn";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { GameValidationError } from "~/game-config-diagnostic/error/GameValidationError";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { validateGameResourcesFn } from "~/game-config-validation/fn/validateGameResourcesFn";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import { readSerapackFileConfigFx } from "~/serapack-artifact/fx/readSerapackFileConfigFx";
import { verifySerapackFileProvenanceFx } from "~/serapack-artifact/fx/verifySerapackFileProvenanceFx";
import type { SerapackFileLayout } from "~/serapack-artifact/type/SerapackFileLayout";
import type { SerapackProvenanceSchema } from "~/serapack-artifact/schema/SerapackProvenanceSchema";
import { createSerapackSourceProvenanceFn } from "~/serapack-admission/fn/createSerapackSourceProvenanceFn";
import { admitSerapackRuntimeFx } from "./admitSerapackRuntimeFx";

export namespace admitSerapackFileFx {
	export interface Props {
		readonly serapackPath: string;
		readonly expectedPackageId?: string;
		readonly runtime?: GameRuntimeEnumSchema.Type;
		/** Hosts may select explicit trust; canonical configuration admission always runs first. */
		readonly verifyProvenanceFx?: (
			layout: SerapackFileLayout,
		) => Effect.Effect<SerapackProvenanceSchema.Type>;
	}
}

/** Admits archive/config invariants before storage mutation; media bodies remain opaque. */
export const admitSerapackFileFx = Effect.fn("admitSerapackFileFx")(function* ({
	serapackPath,
	expectedPackageId,
	runtime,
	verifyProvenanceFx = verifySerapackFileProvenanceFx,
}: admitSerapackFileFx.Props) {
	const layout = yield* readSerapackFileLayoutFx(serapackPath);
	const config = yield* readSerapackFileConfigFx(layout);
	if (runtime !== undefined) yield* admitSerapackRuntimeFx(runtime, config.meta.runtime);
	const packageId = config.meta.id;
	if (expectedPackageId !== undefined && expectedPackageId !== packageId)
		return yield* Effect.fail(
			new Error(
				`Serapack was addressed as package ${expectedPackageId}, but its config declares ${packageId}.`,
			),
		);
	const sourceProvenance = createSerapackSourceProvenanceFn(packageId, config.items);
	const diagnostics = [
		...(yield* validateGameConfigFx({
			config,
			provenance: sourceProvenance,
		})),
		...validateGameResourcesFn({
			config: prepareGameConfigFn(config),
			provenance: prepareGameSourceProvenanceFn(sourceProvenance),
			resources: layout.resources.map((resource) => ({
				uid: resource.uid,
				type: resource.type,
				path: serapackPath,
			})),
		}),
	];
	const errors = diagnostics.filter(
		({ severity }) => severity === DiagnosticSeverityEnumSchema.enum.Error,
	);
	if (errors.length > 0)
		return yield* Effect.fail(
			new GameValidationError({
				diagnostics: errors,
			}),
		);
	return {
		layout,
		config,
		provenance: yield* verifyProvenanceFx(layout),
	};
});
