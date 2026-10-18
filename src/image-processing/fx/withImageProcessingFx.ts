import { Context, Deferred, Effect, Exit, Layer, Scope } from "effect";
import * as RpcClient from "effect/rpc/RpcClient";
import * as Worker from "effect/workers/Worker";
import { ImageProcessingError } from "../error/ImageProcessingError";
import { ImageProcessing } from "../service/ImageProcessing";
import { ImageProcessingRpc } from "../worker/ImageProcessingRpc";

/** A batch owns both workers. Hard termination precedes the RPC scope's graceful cleanup. */
export const withImageProcessingFx = <Value, Failure, Requirements>(
	effect: Effect.Effect<Value, Failure, Requirements>,
	platform: Layer.Layer<Worker.WorkerPlatform | Worker.Spawner>,
	terminateFx: Effect.Effect<void>,
) =>
	Effect.acquireUseRelease(
		Scope.make(),
		(scope) =>
			Effect.gen(function* () {
				const failure = yield* Deferred.make<never, ImageProcessingError>();
				const clientFx = yield* Effect.cached(
					Effect.gen(function* () {
						const host = yield* Layer.buildWithScope(platform, scope);
						const workerPlatform = Context.get(host, Worker.WorkerPlatform);
						// SDK transport fibers can fail before an RPC subscriber exists. Retain that failure.
						const guardedHost = Context.add(host, Worker.WorkerPlatform, {
							spawn: <O, I>(id: number) =>
								workerPlatform.spawn<O, I>(id).pipe(
									Effect.map(
										(worker): Worker.Worker<O, I> => ({
											...worker,
											run: (handler, options) =>
												worker.run(handler, options).pipe(
													Effect.tapCause((cause) =>
														Deferred.fail(
															failure,
															new ImageProcessingError({
																message: "Image worker failed.",
																cause,
															}),
														),
													),
												),
										}),
									),
								),
						});
						const context = yield* Layer.buildWithScope(
							RpcClient.layerProtocolWorker({
								size: 2,
								concurrency: 1,
							}).pipe(Layer.provide(Layer.succeedContext(guardedHost))),
							scope,
						).pipe(
							Effect.raceFirst(Deferred.await(failure)),
							Effect.mapError(
								(cause) =>
									new ImageProcessingError({
										message: "Image workers could not start.",
										cause,
									}),
							),
						);
						const client = yield* RpcClient.make(ImageProcessingRpc).pipe(
							Effect.provide(context),
							Effect.provideService(Scope.Scope, scope),
							Effect.mapError(
								(cause) =>
									new ImageProcessingError({
										message: "Image workers could not start.",
										cause,
									}),
							),
						);
						// A broken entry/transport fails startup instead of leaving an import waiting forever.
						yield* client.Ready().pipe(
							Effect.timeout("15 seconds"),
							Effect.mapError(
								(cause) =>
									new ImageProcessingError({
										message: "Image workers did not become ready.",
										cause,
									}),
							),
						);
						return client;
					}),
				);
				return yield* Effect.provideService(effect, ImageProcessing, {
					processFx: (request) =>
						Effect.flatMap(clientFx, (client) =>
							client.Process({
								...request,
								// Callers retain ownership; only an exact, private view crosses the transferable boundary.
								bytes: Uint8Array.from(request.bytes),
							}),
						).pipe(
							Effect.raceFirst(Deferred.await(failure)),
							Effect.mapError(
								(cause) =>
									new ImageProcessingError({
										message:
											typeof cause === "string"
												? cause
												: "Image worker failed.",
										cause,
									}),
							),
							Effect.interruptible,
						),
				}).pipe(Effect.interruptible);
			}),
		(scope, exit) =>
			terminateFx.pipe(
				Effect.andThen(Scope.close(scope, Exit.isSuccess(exit) ? Exit.void : exit)),
			),
	);
