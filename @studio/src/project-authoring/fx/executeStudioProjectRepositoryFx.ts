import { Effect } from "effect";

import { formatApplicationDiagnosticTextFn } from "~/diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { StudioDiagnosticLog } from "~studio/diagnostics/service/StudioDiagnosticLog";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";

import { ProjectBackend } from "~studio/project-authoring/service/ProjectBackend";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";

type StudioProjectOperationPhase = "service availability" | "repository execution";

const toTransportFailureFn = (
	error: ProjectRepositoryError,
): StudioProjectTransport.Result<never> => ({
	type: "failure",
	error: {
		operation: error.operation,
		...(error.reason === undefined
			? {}
			: {
					reason: error.reason,
				}),
		message: error.message,
		...(error.diagnostics === undefined
			? {}
			: {
					diagnostics: error.diagnostics,
				}),
	},
});

const toApplicationFailureDetailFn = (error: ProjectRepositoryError) => ({
	name: error.name,
	message: error.message,
	...(error.stack === undefined
		? {}
		: {
				stack: error.stack,
			}),
	...(error.cause === undefined
		? {}
		: {
				cause: error.cause,
			}),
	...(error.diagnostics === undefined
		? {}
		: {
				diagnostics: error.diagnostics,
			}),
});

const reportFailureFx = (
	diagnostics: Pick<StudioDiagnosticLog, "writeApplicationFx">,
	phase: StudioProjectOperationPhase,
	error: ProjectRepositoryError,
) =>
	diagnostics
		.writeApplicationFx({
			level: "error",
			message: `Studio operation failed: ${error.operation}`,
			body: formatApplicationDiagnosticTextFn({
				value: toApplicationFailureDetailFn(error),
				prefix: `Phase: ${phase}`,
			}),
		})
		.pipe(
			Effect.catch(() => Effect.void),
			Effect.as(toTransportFailureFn(error)),
		);

/** Runs one studio-project operation on the backend repository and exposes its stable transport envelope. */
export const executeStudioProjectRepositoryFx = <Value, Requirements>(
	operation: ProjectRepositoryOperation,
	runFx: (
		repository: OwnedStudioProjectRepository,
	) => Effect.Effect<Value, ProjectRepositoryError, Requirements>,
): Effect.Effect<StudioProjectTransport.Result<Value>, never, Requirements | ProjectBackend> =>
	Effect.gen(function* () {
		const { ownership, diagnostics } = yield* ProjectBackend;
		if (ownership.type === "unavailable")
			return yield* reportFailureFx(
				diagnostics,
				"service availability",
				new ProjectRepositoryError({
					operation,
					message: ownership.message,
				}),
			);
		return yield* runFx(ownership.repository).pipe(
			Effect.matchEffect({
				onFailure: (error) => reportFailureFx(diagnostics, "repository execution", error),
				onSuccess: (value) =>
					Effect.succeed({
						type: "success" as const,
						value,
					}),
			}),
		);
	});
