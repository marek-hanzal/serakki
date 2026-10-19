import * as BrowserWorker from "@effect/platform-browser/BrowserWorker";
import { Effect, type Layer } from "effect";
import type * as WorkerPlatform from "effect/workers/Worker";

export namespace createBrowserWorkerHostFx {
	export interface Host {
		readonly platform: Layer.Layer<WorkerPlatform.WorkerPlatform | WorkerPlatform.Spawner>;
		readonly terminateFx: Effect.Effect<void>;
	}
}

/** The batch RPC owner calls terminateFx before closing its protocol scope. */
export const createBrowserWorkerHostFx = (moduleUrl: URL) =>
	Effect.sync((): createBrowserWorkerHostFx.Host => {
		const workers = new Set<Worker>();
		let bootstrapUrl: string | undefined;
		return {
			platform: BrowserWorker.layer(() => {
				// An app-origin module can import the emitted worker from a separate asset CDN.
				bootstrapUrl ??= URL.createObjectURL(
					new Blob(
						[
							`import ${JSON.stringify(moduleUrl.href)};`,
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
			terminateFx: Effect.sync(() => {
				for (const worker of workers) worker.terminate();
				workers.clear();
				if (bootstrapUrl !== undefined) URL.revokeObjectURL(bootstrapUrl);
			}),
		};
	});
