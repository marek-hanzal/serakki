import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import * as NodeWorker from "@effect/platform-node/NodeWorker";
import { Effect, Option } from "effect";
import { ImageProcessing } from "../service/ImageProcessing";
import { NodeImageWorkerUrl } from "../worker/NodeImageWorkerUrl";
import { withImageProcessingFx } from "./withImageProcessingFx";

/** Nested native operations share the enclosing batch. */
export const withNodeImageProcessingFx = <Value, Failure, Requirements>(
	effect: Effect.Effect<Value, Failure, Requirements>,
) =>
	Effect.suspend(() =>
		Effect.gen(function* () {
			const existing = yield* Effect.serviceOption(ImageProcessing);
			if (Option.isSome(existing))
				return yield* Effect.provideService(effect, ImageProcessing, existing.value);
			const workers = new Set<Worker>();
			return yield* withImageProcessingFx(
				effect,
				NodeWorker.layer(() => {
					// A filename string, not a URL, lets pkg's SEA worker hook load embedded files.
					const worker = new Worker(fileURLToPath(NodeImageWorkerUrl), {
						execArgv: [],
					});
					workers.add(worker);
					worker.once("exit", () => workers.delete(worker));
					return worker;
				}),
				Effect.promise(async () => {
					await Promise.all(Array.from(workers, (worker) => worker.terminate()));
				}),
			);
		}),
	);
