import { Effect, Result } from "effect";
import { isMatching, match, P } from "ts-pattern";

import type { StudioProjectTransport } from "~studio/project-authoring/type/StudioProjectTransport";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { type ProjectRepositoryOperation } from "~studio/project-authoring/type/ProjectRepositoryOperation";
import { GameDiagnosticsSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticsSchema";

const parseEnvelopeFn = <Value>(
	candidate: StudioProjectTransport.Result<Value>,
): Result.Result<StudioProjectTransport.Result<Value>, Error> => {
	if (typeof candidate !== "object" || candidate === null || !("type" in candidate)) {
		return Result.fail(new Error("Project backend returned no result envelope."));
	}
	const admitted = match(candidate)
		.with(
			{
				type: "success",
			},
			(candidate) =>
				// Presence accepts undefined and leaves value access inside the later parse Effect.try.
				"value" in candidate,
		)
		.with(
			{
				type: "failure",
			},
			(candidate) => {
				if (
					// biome-ignore lint/plugin/review-long-condition: Presence is checked before failure values so inherited fields and throwing accessors retain the existing transport rejection boundary.
					!("error" in candidate) ||
					typeof candidate.error !== "object" ||
					candidate.error === null ||
					!("operation" in candidate.error) ||
					!("message" in candidate.error)
				)
					return false;
				return isMatching(
					{
						operation: P.string,
						message: P.string,
					},
					candidate.error,
				);
			},
		)
		.otherwise(() => false);
	return admitted
		? Result.succeed(candidate)
		: Result.fail(new Error("Project backend returned an invalid result envelope."));
};

/** Calls one project transport and admits its result envelope as a value or a typed repository failure. */
export const invokeProjectTransportFx = <Value, Output>({
	callFn,
	operation,
	parseFn,
	requestMessage = "The Studio request failed.",
	responseMessage = "The Studio response is invalid.",
	readyFx = Effect.void,
}: {
	readonly callFn: () => Promise<StudioProjectTransport.Result<Value>>;
	readonly operation: ProjectRepositoryOperation;
	readonly parseFn: (value: Value) => Output;
	readonly requestMessage?: string;
	readonly responseMessage?: string;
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
			Effect.flatMap((result) =>
				match(result)
					.with(
						{
							type: "success",
						},
						(result) =>
							Effect.try({
								try: () => parseFn(result.value),
								catch: (cause) =>
									new ProjectRepositoryError({
										operation,
										message: responseMessage,
										cause,
									}),
							}),
					)
					.with(
						{
							type: "failure",
						},
						(result) =>
							Effect.try({
								try: () => {
									const error = result.error;
									return new ProjectRepositoryError({
										operation: error.operation,
										...(error.reason === "revision-conflict"
											? {
													reason: error.reason,
												}
											: {}),
										message: error.message,
										...(error.diagnostics === undefined
											? {}
											: {
													diagnostics: GameDiagnosticsSchema.parse(
														error.diagnostics,
													),
												}),
									});
								},
								catch: (cause) =>
									new ProjectRepositoryError({
										operation,
										message: responseMessage,
										cause,
									}),
							}).pipe(Effect.flatMap((failure) => Effect.fail(failure))),
					)
					.exhaustive(),
			),
		);
