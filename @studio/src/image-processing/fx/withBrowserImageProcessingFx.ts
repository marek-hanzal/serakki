import { Effect, Option } from "effect";
import { ImageProcessing } from "../service/ImageProcessing";
import { createBrowserWorkerHostFx } from "~studio/worker-rpc/fx/createBrowserWorkerHostFx";
import { withImageProcessingFx } from "./withImageProcessingFx";
import imageWorkerUrl from "../worker/imageProcessing.browser.worker.ts?worker&url";

export const withBrowserImageProcessingFx = <Value, Failure, Requirements>(
	effect: Effect.Effect<Value, Failure, Requirements>,
) =>
	Effect.gen(function* () {
		const existing = yield* Effect.serviceOption(ImageProcessing);
		if (Option.isSome(existing))
			return yield* Effect.provideService(effect, ImageProcessing, existing.value);
		const host = yield* createBrowserWorkerHostFx(new URL(imageWorkerUrl, import.meta.url));
		return yield* withImageProcessingFx(effect, host.platform, host.terminateFx);
	});
