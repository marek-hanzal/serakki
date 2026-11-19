import { Effect, Semaphore } from "effect";
import { match } from "ts-pattern";
import { ProjectSqlError } from "~studio/project-sql/error/ProjectSqlError";
import type { ProjectSql } from "~studio/project-sql/type/ProjectSql";

/** Exactly one in-flight operation owns the worker; cancellation retires its whole synchronous WASM generation. */
export const createProjectSqlClientFx = Effect.fn("createProjectSqlClientFx")(function* (
	spawnFx: Effect.Effect<ProjectSql.Host, ProjectSqlError>,
) {
	const admission = yield* Semaphore.make(1);
	let host: ProjectSql.Host | undefined;
	let source: ProjectSql.Source | undefined;
	let closed = false;
	let sequence = 0;
	let pending:
		| {
				readonly id: number;
				readonly resumeFn: (response: ProjectSql.Response) => void;
		  }
		| undefined;
	const retireFx = Effect.promise(async () => {
		const previous = host;
		host = undefined;
		source = undefined;
		const request = pending;
		pending = undefined;
		request?.resumeFn({
			requestId: request.id,
			status: "error",
			message: "SQL worker generation was retired.",
		});
		await previous?.terminateFn();
	});
	const sendFx = (request: ProjectSql.Request) =>
		Effect.gen(function* () {
			if (host === undefined) {
				const next = yield* spawnFx;
				host = next;
				next.subscribeFn(
					(response) => {
						if (host === next && response.requestId === pending?.id)
							pending.resumeFn(response);
					},
					(message) => {
						if (host !== next) return;
						const request = pending;
						host = undefined;
						source = undefined;
						pending = undefined;
						void next.terminateFn();
						request?.resumeFn({
							requestId: request.id,
							status: "error",
							message,
						});
					},
				);
			}
			const target = host;
			return yield* Effect.callback<string, ProjectSqlError>((resume) => {
				pending = {
					id: request.requestId,
					resumeFn: (response) => {
						pending = undefined;
						resume(
							match(response)
								.with(
									{
										status: "success",
									},
									({ text }) => Effect.succeed(text),
								)
								.with(
									{
										status: "error",
									},
									({ message }) =>
										Effect.fail(
											new ProjectSqlError({
												message,
											}),
										),
								)
								.exhaustive(),
						);
					},
				};
				try {
					target.postMessageFn(request);
				} catch (cause) {
					pending = undefined;
					resume(
						Effect.fail(
							new ProjectSqlError({
								message: cause instanceof Error ? cause.message : String(cause),
							}),
						),
					);
				}
			}).pipe(
				Effect.timeout("30 seconds"),
				Effect.catchTag("TimeoutError", () =>
					retireFx.pipe(
						Effect.andThen(
							Effect.fail(
								new ProjectSqlError({
									message: "SQL worker did not settle within 30 seconds.",
								}),
							),
						),
					),
				),
				Effect.onInterrupt(() => retireFx),
			);
		});
	return {
		executeFx: (next, command) =>
			admission.withPermits(1)(
				Effect.gen(function* () {
					if (closed)
						return yield* Effect.fail(
							new ProjectSqlError({
								message: "SQL owner is closed.",
							}),
						);
					if (source !== next) {
						yield* sendFx({
							kind: "publish",
							requestId: ++sequence,
							source: next,
						});
						source = next;
					}
					return yield* sendFx({
						...command,
						requestId: ++sequence,
					});
				}),
			),
		closeFx: Effect.sync(() => {
			closed = true;
		}).pipe(Effect.andThen(retireFx)),
		closeSyncFn: () => {
			closed = true;
			const previous = host;
			host = undefined;
			source = undefined;
			const request = pending;
			pending = undefined;
			request?.resumeFn({
				requestId: request.id,
				status: "error",
				message: "SQL owner is closed.",
			});
			void previous?.terminateFn();
		},
	} satisfies ProjectSql;
});
