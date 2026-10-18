import { Worker } from "node:worker_threads";
import * as NodeWorker from "@effect/platform-node/NodeWorker";
import { Effect, Option } from "effect";
import { ImageProcessing } from "../service/ImageProcessing";
import { NodeImageWorkerUrl } from "../worker/NodeImageWorkerUrl";
import { withImageProcessingFx } from "./withImageProcessingFx";

/** Nested native operations share the enclosing batch; source tools use the same TS worker through tsx. */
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
					const worker = new Worker(NodeImageWorkerUrl, {
						execArgv: NodeImageWorkerUrl.pathname.endsWith(".ts")
							? [
									"--import",
									import.meta.resolve("tsx"),
								]
							: [],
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
