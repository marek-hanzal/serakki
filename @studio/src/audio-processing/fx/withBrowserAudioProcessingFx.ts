import { Effect } from "effect";
import * as RpcClient from "effect/rpc/RpcClient";
import { createBrowserWorkerHostFx } from "~studio/worker-rpc/fx/createBrowserWorkerHostFx";
import { withWorkerRpcFx } from "~studio/worker-rpc/fx/withWorkerRpcFx";
import { AudioProcessingError } from "../error/AudioProcessingError";
import { AudioProcessing } from "../service/AudioProcessing";
import { AudioProcessingRpc } from "../schema/AudioProcessingRpc";
import audioWorkerUrl from "../worker/audioProcessing.browser.worker.ts?worker&url";

/** One audio worker per batch; caller PCM and original Ogg bytes remain owned by the caller. */
export const withBrowserAudioProcessingFx = <Value, Failure, Requirements>(
	effect: Effect.Effect<Value, Failure, Requirements>,
) =>
	Effect.gen(function* () {
		const host = yield* createBrowserWorkerHostFx(new URL(audioWorkerUrl, import.meta.url));
		return yield* withWorkerRpcFx(
			{
				platform: host.platform,
				terminateFx: host.terminateFx,
				size: 1,
				clientFx: RpcClient.make(AudioProcessingRpc),
				readyFx: (client) => client.Ready(),
				errorFn: (phase, cause) =>
					new AudioProcessingError({
						message: {
							startup: "Audio worker could not start.",
							ready: "Audio worker did not become ready.",
							request: typeof cause === "string" ? cause : "Audio worker failed.",
						}[phase],
						cause,
					}),
			},
			(client) =>
				Effect.provideService(effect, AudioProcessing, {
					processFx: (request) =>
						client.requestFx((rpc) =>
							rpc.Process({
								channels: request.channels.map((channel) =>
									Float32Array.from(channel),
								),
								...(request.original === undefined
									? {}
									: {
											original: Uint8Array.from(request.original),
										}),
							}),
						),
				}),
		);
	});
