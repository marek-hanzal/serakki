import { Effect, Result } from "effect";

import type { EditorProjectTransport } from "~/project-authoring/type/EditorProjectTransport";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~/project-authoring/type/ProjectRepositoryOperation";
import { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";

const parseEnvelopeFn = <Value>(
	candidate: EditorProjectTransport.Result<Value>,
): Result.Result<EditorProjectTransport.Result<Value>, Error> => {
	if (typeof candidate !== "object" || candidate === null || !("type" in candidate)) {
		return Result.fail(new Error("Project backend returned no result envelope."));
	}
	if (candidate.type === "success" && "value" in candidate) {
		return Result.succeed(candidate);
	}
	// biome-ignore-start lint/plugin/review-long-condition: A failure envelope is usable only with a structured operation and message.
	if (
		candidate.type === "failure" &&
		"error" in candidate &&
		typeof candidate.error === "object" &&
		candidate.error !== null &&
		"operation" in candidate.error &&
		"message" in candidate.error &&
		typeof candidate.error.operation === "string" &&
		typeof candidate.error.message === "string"
	) {
		return Result.succeed(candidate);
	}
	// biome-ignore-end lint/plugin/review-long-condition: Failure envelope admission ends here.
	return Result.fail(new Error("Project backend returned an invalid result envelope."));
};

export const invokeProjectTransportFx = <Value, Output>({
	callFn,
	operation,
	parseFn,
	requestMessage,
	responseMessage,
	readyFx = Effect.void,
}: {
	readonly callFn: () => Promise<EditorProjectTransport.Result<Value>>;
	readonly operation: ProjectRepositoryOperation;
	readonly parseFn: (value: Value) => Output;
	readonly requestMessage: string;
	readonly responseMessage: string;
	readonly readyFx?: Effect.Effect<void, unknown>;
}) =>
	readyFx
		.pipe(
			Effect.mapError(
				(cause) =>
					new ProjectRepositoryError({
						operation,
						message: requestMessage,
						cause,
					}),
			),
			Effect.andThen(
				Effect.tryPromise({
					try: callFn,
					catch: (cause) =>
						new ProjectRepositoryError({
							operation,
							message: requestMessage,
							cause,
						}),
				}),
			),
		)
		.pipe(
			Effect.flatMap((candidate) =>
				Effect.fromResult(parseEnvelopeFn<Value>(candidate)).pipe(
					Effect.mapError(
						(cause) =>
							new ProjectRepositoryError({
								operation,
								message: responseMessage,
								cause,
							}),
					),
				),
			),
			Effect.flatMap((result) => {
				if (result.type === "success") {
					return Effect.try({
						try: () => parseFn(result.value),
						catch: (cause) =>
							new ProjectRepositoryError({
								operation,
								message: responseMessage,
								cause,
							}),
					});
				}
				return Effect.try({
					try: () =>
						new ProjectRepositoryError({
							operation: result.error.operation,
							...(result.error.reason === "revision-conflict" ||
							result.error.reason === "published-id"
								? {
										reason: result.error.reason,
									}
								: {}),
							message: result.error.message,
							...(result.error.diagnostics === undefined
								? {}
								: {
										diagnostics: GameDiagnosticsSchema.parse(
											result.error.diagnostics,
										),
									}),
						}),
					catch: (cause) =>
						new ProjectRepositoryError({
							operation,
							message: responseMessage,
							cause,
						}),
				}).pipe(Effect.flatMap((failure) => Effect.fail(failure)));
			}),
		);
