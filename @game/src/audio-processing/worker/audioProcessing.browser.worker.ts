import * as BrowserWorkerRunner from "@effect/platform-browser/BrowserWorkerRunner";
import { Effect, Layer, Semaphore } from "effect";
import * as RpcServer from "effect/rpc/RpcServer";
import { processAudioFx } from "../fx/processAudioFx";
import { AudioProcessingRpc } from "../schema/AudioProcessingRpc";

const handlers = AudioProcessingRpc.toLayer(
	Effect.gen(function* () {
		const gate = yield* Semaphore.make(1);
		return {
			Ready: () => Effect.void,
			Process: (request) =>
				gate
					.withPermits(1)(processAudioFx(request))
					.pipe(
						Effect.mapError((cause) =>
							cause instanceof Error ? cause.message : String(cause),
						),
					),
		};
	}),
);

RpcServer.layer(AudioProcessingRpc).pipe(
	Layer.provide(handlers),
	Layer.provide(RpcServer.layerProtocolWorkerRunner),
	Layer.provide(BrowserWorkerRunner.layer),
	Layer.launch,
	Effect.runFork,
);
