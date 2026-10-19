import { type Cause, Effect } from "effect";
import * as Worker from "effect/workers/Worker";

/** Worker transport fibers may fail before RPC subscribes; the domain retains that failure. */
export const createWorkerFailurePlatformFx = (
	platform: Worker.WorkerPlatform["Service"],
	reportFailureFx: (cause: Cause.Cause<unknown>) => Effect.Effect<unknown>,
) =>
	Effect.sync(() =>
		Worker.WorkerPlatform.of({
			spawn: <O, I>(id: number) =>
				platform.spawn<O, I>(id).pipe(
					Effect.map(
						(worker): Worker.Worker<O, I> => ({
							...worker,
							run: (handler, options) =>
								worker.run(handler, options).pipe(Effect.tapCause(reportFailureFx)),
						}),
					),
				),
		}),
	);
