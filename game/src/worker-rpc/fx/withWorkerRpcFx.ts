import { Cause, Context, Deferred, Effect, Exit, Layer, Scope } from "effect";
import * as RpcClient from "effect/rpc/RpcClient";
import * as Worker from "effect/workers/Worker";

export namespace withWorkerRpcFx {
	export interface Props<Client, Failure> {
		readonly platform: Layer.Layer<Worker.WorkerPlatform | Worker.Spawner>;
		readonly size: number;
		readonly clientFx: Effect.Effect<Client, never, RpcClient.Protocol | Scope.Scope>;
		readonly readyFx: (client: Client) => Effect.Effect<unknown, unknown>;
		readonly errorFn: (phase: "startup" | "ready" | "request", cause: unknown) => Failure;
		readonly terminateFx: Effect.Effect<void>;
	}

	export interface Client<Client, Failure> {
		readonly requestFx: <Value, Error, Requirements>(
			callFx: (client: Client) => Effect.Effect<Value, Error, Requirements>,
		) => Effect.Effect<Value, Failure, Requirements>;
	}
}

/** A preparation batch owns its lazy RPC pool; hard termination precedes graceful protocol cleanup. */
export const withWorkerRpcFx = <Client, WorkerFailure, Value, Failure, Requirements>(
	props: withWorkerRpcFx.Props<Client, WorkerFailure>,
	useFx: (
		client: withWorkerRpcFx.Client<Client, WorkerFailure>,
	) => Effect.Effect<Value, Failure, Requirements>,
) =>
	Effect.acquireUseRelease(
		Scope.make(),
		(scope) =>
			Effect.gen(function* () {
				const failure = yield* Deferred.make<never, WorkerFailure>();
				const clientFx = yield* Effect.cached(
					Effect.gen(function* () {
						const host = yield* Layer.buildWithScope(props.platform, scope);
						const platform = Context.get(host, Worker.WorkerPlatform);
						// Transport fibers can fail before the first RPC subscriber; retain that failure.
						const guardedHost = Context.add(host, Worker.WorkerPlatform, {
							spawn: <Output, Input>(id: number) =>
								platform.spawn<Output, Input>(id).pipe(
									Effect.map(
										(worker): Worker.Worker<Output, Input> => ({
											...worker,
											run: (handler, options) =>
												worker
													.run(handler, options)
													.pipe(
														Effect.tapCause((cause) =>
															Deferred.fail(
																failure,
																props.errorFn("request", cause),
															),
														),
													),
										}),
									),
								),
						});
						const context = yield* Layer.buildWithScope(
							RpcClient.layerProtocolWorker({
								size: props.size,
								concurrency: 1,
							}).pipe(Layer.provide(Layer.succeedContext(guardedHost))),
							scope,
						).pipe(
							Effect.raceFirst(Deferred.await(failure)),
							Effect.mapError((cause) => props.errorFn("startup", cause)),
						);
						const client = yield* props.clientFx.pipe(
							Effect.provide(context),
							Effect.provideService(Scope.Scope, scope),
						);
						yield* props.readyFx(client).pipe(
							Effect.timeout("15 seconds"),
							Effect.mapError((cause) => props.errorFn("ready", cause)),
						);
						return client;
					}),
				);
				return yield* useFx({
					requestFx: (callFx) =>
						Effect.flatMap(clientFx, callFx).pipe(
							Effect.raceFirst(Deferred.await(failure)),
							Effect.mapError((cause) => props.errorFn("request", cause)),
							Effect.interruptible,
						),
				}).pipe(Effect.interruptible);
			}),
		(scope, exit) =>
			props.terminateFx.pipe(
				Effect.ensuring(Scope.close(scope, Exit.isSuccess(exit) ? Exit.void : exit)),
			),
	).pipe(
		// Typed callers must not select away a worker cleanup sibling from the combined exit.
		Effect.catchCause((cause) =>
			cause.reasons.length > 1 && Cause.hasFails(cause)
				? Effect.die(cause)
				: Effect.failCause(cause),
		),
	);
