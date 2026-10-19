import { Effect } from "effect";
import { createBrowserWorkerHostFx } from "~/worker-rpc/fx/createBrowserWorkerHostFx";
import { withImageProcessingFx } from "./withImageProcessingFx";
import imageWorkerUrl from "../worker/imageProcessing.browser.worker.ts?worker&url";

export const withBrowserImageProcessingFx = <Value, Failure, Requirements>(
	effect: Effect.Effect<Value, Failure, Requirements>,
) =>
	Effect.gen(function* () {
		const host = yield* createBrowserWorkerHostFx(new URL(imageWorkerUrl, import.meta.url));
		return yield* withImageProcessingFx(effect, host.platform, host.terminateFx);
	});
