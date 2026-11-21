import { Effect, Semaphore } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { Preferences } from "~/application-settings/service/Preferences";
import type { PreferencesPatchSchema } from "~/application-settings/schema/PreferencesPatchSchema";
import { preferencesReadFn } from "~/application-backend/serverfn/preferencesReadFn";
import { preferencesWriteFn } from "~/application-backend/serverfn/preferencesWriteFn";

/**
 * One client admits reads and writes in issue order, so a read observes every earlier write and an
 * older response never overtakes a newer value. An admitted write settles even when its caller is
 * interrupted; a queued or in-flight read is abandoned with its request.
 */
export const createHttpPreferencesFx = Effect.fn("createHttpPreferencesFx")(function* (
	connection: BackendConnection,
) {
	const requests = yield* Semaphore.make(1);
	let tutorialWriteRevision = 0;
	const admitWriteFx = (requestFx: Effect.Effect<void, unknown>) =>
		connection.readyFx.pipe(
			Effect.andThen(requests.withPermits(1)(Effect.uninterruptible(requestFx))),
		);
	const writeFx = (patch: PreferencesPatchSchema.Type) =>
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
		updateFx: (patch) =>
			Effect.suspend(() => {
				if (patch.tutorialSeen !== undefined) tutorialWriteRevision += 1;
				return admitWriteFx(writeFx(patch));
			}),
		readTutorialWriteRevisionFn: () => tutorialWriteRevision,
		acknowledgeTutorialIfUnchangedFx: (writeRevision) =>
			admitWriteFx(
				Effect.suspend(() =>
					writeRevision === tutorialWriteRevision
						? writeFx({
								tutorialSeen: true,
							})
						: Effect.void,
				),
			),
	} satisfies Preferences;
});
