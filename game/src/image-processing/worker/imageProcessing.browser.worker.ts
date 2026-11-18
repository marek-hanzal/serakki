import avif from "@jsquash/avif/codec/enc/avif_enc.wasm?url";
import avifDecode from "@jsquash/avif/codec/dec/avif_dec.wasm?url";
import png from "@jsquash/png/codec/pkg/squoosh_png_bg.wasm?url";
import webp from "@jsquash/webp/codec/dec/webp_dec.wasm?url";
import resize from "@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm?url";
import jpeg from "@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm?url";
import * as BrowserWorkerRunner from "@effect/platform-browser/BrowserWorkerRunner";
import { Effect, Layer } from "effect";
import * as RpcServer from "effect/rpc/RpcServer";
import { createImageWorkerLayerFx } from "../fx/createImageWorkerLayerFx";
import { ImageProcessingRpc } from "../schema/ImageProcessingRpc";

const urls = {
	avif,
	avifDecode,
	png,
	webp,
	resize,
	jpeg,
};
const handlers = createImageWorkerLayerFx((codec) =>
	Effect.tryPromise({
		try: async () => {
			const response = await fetch(new URL(urls[codec], import.meta.url));
			if (!response.ok) throw new Error(`Image codec ${codec} returned ${response.status}.`);
			return new Uint8Array(await response.arrayBuffer());
		},
		catch: (cause) =>
			new Error(`Image codec ${codec} could not be loaded.`, {
				cause,
			}),
	}),
);
RpcServer.layer(ImageProcessingRpc).pipe(
	Layer.provide(handlers),
	Layer.provide(RpcServer.layerProtocolWorkerRunner),
	Layer.provide(BrowserWorkerRunner.layer),
	Layer.launch,
	Effect.runFork,
);
