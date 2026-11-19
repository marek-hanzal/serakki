import { Effect } from "effect";

import { formatApplicationDiagnosticTextFn } from "~/application-diagnostics/fn/formatApplicationDiagnosticTextFn";
import type { StudioDiagnosticLog } from "~studio/application-diagnostics/service/StudioDiagnosticLog";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

type StudioProjectOperationPhase =
	| "request validation"
	| "service availability"
	| "repository execution";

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

// Deliberately whitelist identities and revision tokens, never authored content or resource bodies.
const readRevisionContextFn = (value: unknown) => {
	if (typeof value === "string")
		return {
			projectId: value,
		};
	if (typeof value !== "object" || value === null) return {};
	const context: Record<string, string | number> = {};
	for (const key of [
		"projectId",
		"expectedRevision",
		"previousRevision",
		"revision",
		"uid",
		"resourceUid",
	] as const) {
		if (!(key in value)) continue;
		const field = Reflect.get(value, key);
		if (typeof field === "string" || typeof field === "number") context[key] = field;
	}
	return context;
};

const reportSuccessFx = (
	diagnostics: Pick<StudioDiagnosticLog, "writeApplicationFx">,
	operation: ProjectRepositoryOperation,
	request: unknown,
	value: unknown,
) => {
	const result =
		typeof value === "object" && value !== null && "project" in value ? value.project : value;
	const resultContext = readRevisionContextFn(result);
	if (
		operation === "read-project" ||
		operation === "read-project-build" ||
		resultContext.revision === undefined
	)
		return Effect.void;
	return diagnostics
		.writeApplicationFx({
			level: "info",
			message: `Studio operation completed: ${operation}`,
			body: JSON.stringify({
				source: "project-backend",
				request: readRevisionContextFn(request),
				result: resultContext,
			}),
		})
		.pipe(Effect.catch(() => Effect.void));
};

/** Admits and runs one studio-project operation, then exposes its stable transport envelope. */
export const executeStudioProjectRepositoryFx = <
	Request,
	Value,
	Requirements,
	Repository extends ProjectRepository.Service,
>(
	operation: ProjectRepositoryOperation,
	ownership:
		| {
				readonly type: "ready";
				readonly repository: Repository;
		  }
		| {
				readonly type: "unavailable";
				readonly message: string;
		  },
	diagnostics: Pick<StudioDiagnosticLog, "writeApplicationFx">,
	requestFx: Effect.Effect<Request, ProjectRepositoryError, never>,
	runFx: (
		repository: Repository,
		request: Request,
	) => Effect.Effect<Value, ProjectRepositoryError, Requirements>,
): Effect.Effect<StudioProjectTransport.Result<Value>, never, Requirements> =>
	requestFx.pipe(
		Effect.matchEffect({
			onFailure: (error) => reportFailureFx(diagnostics, "request validation", error),
			onSuccess: (request) => {
				if (ownership.type === "unavailable") {
					return reportFailureFx(
						diagnostics,
						"service availability",
						new ProjectRepositoryError({
							operation,
							message: ownership.message,
						}),
					);
				}
				return runFx(ownership.repository, request).pipe(
					Effect.matchEffect({
						onFailure: (error) =>
							reportFailureFx(diagnostics, "repository execution", error),
						onSuccess: (value) =>
							reportSuccessFx(diagnostics, operation, request, value).pipe(
								Effect.as({
									type: "success" as const,
									value,
								}),
							),
					}),
				);
			},
		}),
	);
