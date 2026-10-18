import * as BrowserWorker from "@effect/platform-browser/BrowserWorker";
import { Effect } from "effect";
import { withImageProcessingFx } from "./withImageProcessingFx";
import imageWorkerUrl from "../worker/imageProcessing.browser.worker.ts?worker&url";

export const withBrowserImageProcessingFx = <Value, Failure, Requirements>(
	effect: Effect.Effect<Value, Failure, Requirements>,
) =>
	Effect.suspend(() => {
		const workers = new Set<Worker>();
		let bootstrapUrl: string | undefined;
		return withImageProcessingFx(
			effect,
			BrowserWorker.layer(() => {
				// The app and asset CDN have different origins. A local module imports the emitted CDN worker.
				bootstrapUrl ??= URL.createObjectURL(
					new Blob(
						[
							`import ${JSON.stringify(new URL(imageWorkerUrl, import.meta.url).href)};`,
						],
						{
							type: "text/javascript",
						},
					),
				);
				const worker = new Worker(bootstrapUrl, {
					type: "module",
				});
				workers.add(worker);
				return worker;
			}),
			Effect.sync(() => {
				for (const worker of workers) worker.terminate();
				workers.clear();
				if (bootstrapUrl !== undefined) URL.revokeObjectURL(bootstrapUrl);
			}),
		);
	});
