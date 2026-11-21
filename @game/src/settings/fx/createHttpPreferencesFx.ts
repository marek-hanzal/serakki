import { Effect, Semaphore } from "effect";
import type { BackendConnection } from "~/client/service/BackendConnection";
import type { PreferencesSchema } from "~/settings/schema/PreferencesSchema";
import { preferencesReadFn } from "~/settings/serverfn/preferencesReadFn";
import { preferencesWriteFn } from "~/settings/serverfn/preferencesWriteFn";

export namespace createHttpPreferencesFx {
	export interface Output<Snapshot> {
		readonly readFx: Effect.Effect<Snapshot, unknown>;
		readonly updateFx: (
			patch: Readonly<Record<string, unknown>>,
		) => Effect.Effect<void, unknown>;
		/** Decides the patch only once its write is admitted after every earlier one; undefined writes nothing. */
		readonly decideUpdateFx: (
			decideFn: () => Readonly<Record<string, unknown>> | undefined,
		) => Effect.Effect<void, unknown>;
	}
}

/**
 * One client admits reads and writes in issue order, so a read observes every earlier write and an
 * older response never overtakes a newer value. An admitted write settles even when its caller is
 * interrupted; a queued or in-flight read is abandoned with its request. Reads return the snapshot
 * of the application's registered backend.
 */
export const createHttpPreferencesFx = Effect.fn("createHttpPreferencesFx")(function* (
	connection: BackendConnection,
) {
	const requests = yield* Semaphore.make(1);
	const admitWriteFx = (requestFx: Effect.Effect<void, unknown>) =>
		connection.readyFx.pipe(
			Effect.andThen(requests.withPermits(1)(Effect.uninterruptible(requestFx))),
		);
	const writeFx = (patch: Readonly<Record<string, unknown>>) =>
		Effect.tryPromise({
			try: async () => {
				await preferencesWriteFn({
					data: patch,
					fetch: connection.fetchFn,
				});
			},
			catch: (cause) => cause,
		});
	return {
		readFx: connection.readyFx.pipe(
			Effect.andThen(
				requests.withPermits(1)(
					Effect.tryPromise({
						try: (signal) =>
							preferencesReadFn({
								fetch: connection.fetchFn,
								signal,
							}),
						catch: (cause) => cause,
					}),
				),
			),
		),
		updateFx: (patch) => admitWriteFx(writeFx(patch)),
		decideUpdateFx: (decideFn) =>
			admitWriteFx(
				Effect.suspend(() => {
					const patch = decideFn();
					return patch === undefined ? Effect.void : writeFx(patch);
				}),
			),
	} satisfies createHttpPreferencesFx.Output<PreferencesSchema.Type>;
});
