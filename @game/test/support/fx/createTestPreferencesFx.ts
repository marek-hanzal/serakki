import { Effect, Semaphore } from "effect";
import type { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";

export namespace createTestPreferencesFx {
	export type Host = Pick<PlayerPreferences, "readFx" | "updateFx">;
}

/** Delegates to the scenario-installed callbacks, resolved at invocation. */
const callbackHost: createTestPreferencesFx.Host = {
	readFx: Effect.tryPromise({
		try: () => readTestRendererApiFn().preferences.readFn(),
		catch: (cause) => cause,
	}),
	updateFx: (patch) =>
		Effect.tryPromise({
			try: () => readTestRendererApiFn().preferences.updateFn(patch),
			catch: (cause) => cause,
		}),
};

/**
 * Serializes one renderer client over a host (by default the installed callbacks; an in-memory
 * `createPreferencesFx` owner fits as well). A queued caller may cancel; an admitted write keeps its
 * permit until the host settles. Tutorial revisions follow the HTTP client contract, which its own
 * suite proves.
 */
export const createTestPreferencesFx = Effect.fn("createTestPreferencesFx")(function* (
	host: createTestPreferencesFx.Host = callbackHost,
) {
	const requests = yield* Semaphore.make(1);
	let tutorialWriteRevision = 0;
	const admitWriteFx = (requestFx: Effect.Effect<void, unknown>) =>
		requests.withPermits(1)(Effect.uninterruptible(requestFx));
	return {
		readFx: requests.withPermits(1)(host.readFx),
		updateFx: (patch) =>
			Effect.suspend(() => {
				if (patch.tutorialSeen !== undefined) tutorialWriteRevision += 1;
				return admitWriteFx(host.updateFx(patch));
			}),
		readTutorialWriteRevisionFn: () => tutorialWriteRevision,
		acknowledgeTutorialIfUnchangedFx: (writeRevision) =>
			admitWriteFx(
				Effect.suspend(() =>
					writeRevision === tutorialWriteRevision
						? host.updateFx({
								tutorialSeen: true,
							})
						: Effect.void,
				),
			),
	} satisfies PlayerPreferences;
});
