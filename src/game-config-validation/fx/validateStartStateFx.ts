import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { Effect, Result } from "effect";
import { isMatching, P } from "ts-pattern";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSourceProvenance } from "~/game-config-source/type/GameSourceProvenance";
import { planStartFx } from "~/game-start/fx/planStartFx";
import type { StartInvalidDiagnosticSchema } from "~/game-config-diagnostic/schema/StartInvalidDiagnosticSchema";

import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
export namespace validateStartStateFx {
	export interface Props {
		config: GameConfig;
		provenance: GameSourceProvenance;
	}
}

/**
 * Proves offline that the configured start can be materialized by the same
 * sequential start builder used by the runtime command.
 *
 * Runtime still validates the live candidate before commit. This rule owns only
 * the immutable authoring fact that a fresh game can boot at all.
 */
export const validateStartStateFx = Effect.fn("validateStartStateFx")(function* ({
	config,
	provenance,
}: validateStartStateFx.Props) {
	const allocator = yield* makeRuntimeIdAllocatorFx();
	const result = yield* Effect.result(
		planStartFx({
			runtime: {
				cheats: {
					everEnabled: false,
					speedUpGameplay: false,
				},
				time: config.start.time,
				currentSpace: 0,
				spaces: [],
				items: [],
				jobs: [],
			},
			start: config.start,
		}).pipe(
			Effect.provideService(GameConfigFx, config),
			Effect.provideService(RuntimeIdAllocatorFx, allocator),
		),
	);

	if (Result.isSuccess(result)) {
		return [];
	}

	const error = result.failure;
	const failureTag = isMatching(
		{
			_tag: P.string,
		},
		error,
	)
		? error._tag
		: "start:unknown";
	return [
		{
			code: DiagnosticCodeEnumSchema.enum.StartInvalid,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"start",
			],
			source: provenance.start,
			message: `The configured start state cannot boot: ${failureTag}.`,
			failureTag,
		},
	] satisfies StartInvalidDiagnosticSchema.Type[];
});
