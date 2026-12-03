import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { readEngineErrorCodeFn } from "~/engine-worker/fn/readEngineErrorCodeFn";
import { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameSourceProvenance } from "~studio/game-config-diagnostic/type/GameSourceProvenance";
import type { StartInvalidDiagnosticSchema } from "~studio/game-config-diagnostic/schema/StartInvalidDiagnosticSchema";

import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
export namespace validateStartStateFx {
	export interface Props {
		config: GameConfig;
		provenance: GameSourceProvenance;
	}
}

/**
 * Cold authoring admission uses the canonical C++ start operation. Image acquisition
 * and host defects fail the operation; only domain rejection diagnoses the project.
 */
export const validateStartStateFx = Effect.fn("validateStartStateFx")(function* ({
	config,
	provenance,
}: validateStartStateFx.Props) {
	const binding = yield* (yield* EngineImage).loadFx.pipe(Effect.orDie);
	const admission = yield* Effect.try(() => {
		const engine = binding.createFn(
			binding.encodeFn({
				config: readCoreGameConfigFn(config),
				preferences: {
					simpleMode: false,
				},
				initial: {
					kind: "new",
					random: [
						1,
						2,
						3,
						4,
					],
				},
			}),
		);
		try {
			const reply = NativeCommandReplySchema.parse(
				binding.decodeFn(
					engine.command(
						binding.encodeFn({
							op: Skb3.Command["game.start"],
							payload: {},
						}),
					),
				),
			);
			if (reply.outcome.kind === "error")
				return {
					ok: false as const,
					failure: reply.outcome.error,
				};
			const { state } = CheckpointSchema.parse(
				binding.decodeFn(
					engine.query(
						binding.encodeFn({
							op: Skb3.Query["checkpoint.save"],
							payload: {},
						}),
					),
				),
			);
			return {
				ok: true as const,
				globalSpaceUids: state.spaces.map(({ creatingDef }) => creatingDef),
			};
		} finally {
			engine.free();
		}
	})
		.pipe(
			Effect.catch((cause) => {
				const error = cause.cause;
				if (
					!isMatching(
						{
							nativeError: P.instanceOf(Uint8Array),
						},
						error,
					)
				)
					return Effect.fail(error);
				return Effect.try(() => ({
					ok: false as const,
					failure: EngineErrorSchema.parse(binding.decodeFn(error.nativeError)),
				}));
			}),
		)
		.pipe(Effect.orDie);
	if (admission.ok)
		return {
			globalSpaceUids: admission.globalSpaceUids,
			diagnostics: [],
		};
	const code = readEngineErrorCodeFn(admission.failure);
	if (code >= EngineErrorCode.NativeEngineFailure)
		return yield* Effect.die(
			new Error("Engine start validation failed.", {
				cause: admission.failure,
			}),
		);
	const failureTag =
		Object.entries(EngineErrorCode).find(([, value]) => value === code)?.[0] ??
		`engine:0x${code.toString(16)}`;
	const diagnostics = [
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
	return {
		globalSpaceUids: undefined,
		diagnostics,
	};
});
