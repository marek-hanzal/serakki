import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { createTestEngineExecutionFx } from "~test/engine-worker/support/createTestEngineExecutionFx";
import {
	createSessionConfigFn,
	createSessionOpenFn,
} from "~test/game-session/fx/createGameSession.test/fixture";

/** The product execution owns all state; diagnostics are explicit cold captures. */
export const createDiagnosticExecutionFx = ({
	config = createSessionConfigFn(1000),
	sessionId = "diagnostic:test",
	checkpoint,
	identity = {
		projectId: "project:test",
		projectRevision: 1,
	},
}: {
	readonly config?: GameConfigSchema.Type;
	readonly sessionId?: string;
	readonly checkpoint?: CheckpointSchema.Type;
	readonly identity?: NonNullable<GameWorkerProtocolSchema.Open["diagnostics"]>;
} = {}) =>
	Effect.gen(function* () {
		const execution = yield* createTestEngineExecutionFx({
			sessionId,
			open: {
				...createSessionOpenFn(config),
				...(checkpoint === undefined
					? {}
					: {
							initial: {
								kind: "restore" as const,
								checkpoint,
							},
						}),
				diagnostics: identity,
			},
			isSavingEnabledFn: () => false,
			writeSaveFx: () => Effect.die("Diagnostic-only session cannot write a save."),
		});
		const commandFx = (operation: GameWorkerExecution.Operation) =>
			execution.executeFx(
				operation,
				{
					manual: true,
					ephemeral: true,
				},
				() => true,
			);
		const checkpointFx = execution.captureDiagnosticsFx.pipe(
			Effect.map(({ checkpoint: value }) => value),
		);
		const captureFx = execution.captureIncidentFx.pipe(
			Effect.map((capture) => {
				if (capture === null)
					throw new Error("Missing explicitly enabled diagnostic capture.");
				return capture;
			}),
		);
		return {
			execution,
			commandFx,
			checkpointFx,
			captureFx,
			config: prepareGameConfigFn(config),
		};
	});
