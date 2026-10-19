import * as BrowserWorker from "@effect/platform-browser/BrowserWorker";
import { Context, Deferred, Effect, Exit, Layer, Scope } from "effect";
import * as RpcClient from "effect/rpc/RpcClient";
import * as Worker from "effect/workers/Worker";
import { createWorkerFailurePlatformFx } from "~/worker-rpc/fx/createWorkerFailurePlatformFx";
import { AudioProcessingError } from "../error/AudioProcessingError";
import { AudioProcessing } from "../service/AudioProcessing";
import { AudioProcessingRpc } from "../worker/AudioProcessingRpc";
import audioWorkerUrl from "../worker/audioProcessing.browser.worker.ts?worker&url";

/** A batch creates one worker lazily and owns its physical lifetime, including synchronous WASM. */
export const withBrowserAudioProcessingFx = <Value, Failure, Requirements>(
	effect: Effect.Effect<Value, Failure, Requirements>,
) =>
	Effect.suspend(() => {
		const workers = new Set<globalThis.Worker>();
		let bootstrapUrl: string | undefined;
		const platform = BrowserWorker.layer(() => {
			// App-origin bootstrap can import the worker module from the separate asset CDN.
			bootstrapUrl ??= URL.createObjectURL(
				new Blob(
					[
						`import ${JSON.stringify(new URL(audioWorkerUrl, import.meta.url).href)};`,
					],
					{
						type: "text/javascript",
					},
				),
			);
			const worker = new globalThis.Worker(bootstrapUrl, {
				type: "module",
			});
			workers.add(worker);
			return worker;
		});
		return Effect.acquireUseRelease(
			Scope.make(),
			(scope) =>
				Effect.gen(function* () {
					const failure = yield* Deferred.make<never, AudioProcessingError>();
					const clientFx = yield* Effect.cached(
						Effect.gen(function* () {
							const host = yield* Layer.buildWithScope(platform, scope);
							const failurePlatform = yield* createWorkerFailurePlatformFx(
								Context.get(host, Worker.WorkerPlatform),
								(cause) =>
									Deferred.fail(
										failure,
										new AudioProcessingError({
											message: "Audio worker failed.",
											cause,
										}),
									),
							);
							const guardedHost = Context.add(
								host,
								Worker.WorkerPlatform,
								failurePlatform,
							);
							const context = yield* Layer.buildWithScope(
								RpcClient.layerProtocolWorker({
									size: 1,
									concurrency: 1,
								}).pipe(Layer.provide(Layer.succeedContext(guardedHost))),
								scope,
							).pipe(
								Effect.raceFirst(Deferred.await(failure)),
								Effect.mapError(
									(cause) =>
										new AudioProcessingError({
											message: "Audio worker could not start.",
											cause,
										}),
								),
							);
							const client = yield* RpcClient.make(AudioProcessingRpc).pipe(
								Effect.provide(context),
								Effect.provideService(Scope.Scope, scope),
								Effect.mapError(
									(cause) =>
										new AudioProcessingError({
											message: "Audio worker could not start.",
											cause,
										}),
								),
							);
							yield* client.Ready().pipe(
								Effect.timeout("15 seconds"),
								Effect.mapError(
									(cause) =>
										new AudioProcessingError({
											message: "Audio worker did not become ready.",
											cause,
										}),
								),
							);
							return client;
						}),
					);
					return yield* Effect.provideService(effect, AudioProcessing, {
						processFx: (request) =>
							Effect.flatMap(clientFx, (client) =>
								client.Process({
									// The caller retains PCM/original bytes; only private exact views are detached.
									channels: request.channels.map((channel) =>
										Float32Array.from(channel),
									),
									...(request.original === undefined
										? {}
										: {
												original: Uint8Array.from(request.original),
											}),
								}),
							).pipe(
								Effect.raceFirst(Deferred.await(failure)),
								Effect.mapError(
									(cause) =>
										new AudioProcessingError({
											message:
												typeof cause === "string"
													? cause
													: "Audio worker failed.",
											cause,
										}),
								),
								Effect.interruptible,
							),
					}).pipe(Effect.interruptible);
				}),
			(scope, exit) =>
				// Graceful RPC shutdown cannot interrupt a synchronous encoder call.
				Effect.sync(() => {
					for (const worker of workers) worker.terminate();
					workers.clear();
					if (bootstrapUrl !== undefined) URL.revokeObjectURL(bootstrapUrl);
				}).pipe(
					Effect.andThen(Scope.close(scope, Exit.isSuccess(exit) ? Exit.void : exit)),
				),
		);
	});
