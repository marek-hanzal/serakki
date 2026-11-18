import { Cause, Context, Effect, Exit, Scope, Semaphore, Tracer } from "effect";
import { CurrentStackFrame } from "effect/References";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";
import type { PackageAudio } from "~/game-audio/service/PackageAudio";
import { loadGameDirectoryFx } from "~/game-catalog/fx/loadGameDirectoryFx";
import { createGameMediaUrlsFx } from "~/game-catalog/fx/createGameMediaUrlsFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";

interface Playback {
	readonly packageId: string;
	readonly contentHash: string;
	readonly audio: createGameAudioRuntimeFx.Result;
	readonly closeFx: Effect.Effect<void, unknown>;
}

/** One native package mixer survives menu, welcome and exact-package Game replacements. */
export const createPackageAudioFx = Effect.fn("createPackageAudioFx")(function* () {
	const storage = yield* GameDirectoryStorage;
	const registry = yield* AtomRegistry.AtomRegistry;
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	const runForkFn = Effect.runForkWith(context);
	const commands = yield* Scope.make();
	const gate = yield* Semaphore.make(1);
	let current: Playback | undefined;
	let claim: symbol | undefined;
	let generation = 0;
	let closed = false;
	const logFailureFx = (cause: Cause.Cause<unknown>) =>
		Cause.hasInterruptsOnly(cause)
			? Effect.void
			: Effect.logWarning(
					"Package audio failed; application startup and gameplay continue.",
					cause,
				);
	const closeCurrentFx = Effect.suspend(() => {
		const previous = current;
		current = undefined;
		claim = undefined;
		return previous?.closeFx ?? Effect.void;
	});
	const unlockFn = () => {
		if (closed || current === undefined) return;
		runForkFn(
			current.audio.unlockFx.pipe(Effect.catchCause(logFailureFx), Effect.forkIn(commands)),
		);
	};
	const unsubscribeFn = registry.subscribe(SoundSettingsAtom, () => {
		if (!closed && current !== undefined)
			runSyncFn(
				current.audio
					.setSoundFx(registry.get(SoundSettingsAtom))
					.pipe(Effect.catchCause(logFailureFx)),
			);
	});
	if (typeof window !== "undefined") {
		window.addEventListener("pointerdown", unlockFn, true);
		window.addEventListener("keydown", unlockFn, true);
	}
	yield* Effect.addFinalizer(() =>
		Effect.gen(function* () {
			closed = true;
			generation += 1;
			unsubscribeFn();
			if (typeof window !== "undefined") {
				window.removeEventListener("pointerdown", unlockFn, true);
				window.removeEventListener("keydown", unlockFn, true);
			}
			yield* Scope.close(commands, Exit.void);
			yield* gate.withPermits(1)(closeCurrentFx).pipe(Effect.catchCause(logFailureFx));
		}),
	);
	const prepareFx = (packageId: string, request: number, contentHash?: string) =>
		Effect.gen(function* () {
			if (closed || request !== generation) return yield* Effect.interrupt;
			if (
				current?.packageId === packageId &&
				(contentHash === undefined || current.contentHash === contentHash)
			)
				return current;
			yield* closeCurrentFx;
			const scope = yield* Scope.make();
			return yield* Effect.gen(function* () {
				const loaded = yield* loadGameDirectoryFx({
					packageId,
				}).pipe(Effect.provideService(GameDirectoryStorage, storage));
				if (contentHash !== undefined && loaded.descriptor.contentHash !== contentHash)
					return yield* Effect.fail(
						new Error("The audio package changed after Game acquisition."),
					);
				const resources = loaded.payload.resources.filter(
					({ type }) => type === "music" || type === "sfx",
				);
				const urls = yield* createGameMediaUrlsFx(resources);
				yield* Scope.addFinalizer(scope, urls.releaseFx);
				const { music, sfx } = loaded.payload.config;
				const audio = yield* Effect.acquireRelease(
					createGameAudioRuntimeFx({
						game: {
							config: {
								music,
								sfx,
							},
							resources,
							getResourceUrlFn: urls.getFn,
						},
						sound: registry.get(SoundSettingsAtom),
					}),
					(value) => value.closeFx.pipe(Effect.catchCause(logFailureFx)),
				);
				yield* audio.prepareFx;
				if (closed || request !== generation) return yield* Effect.interrupt;
				const playback: Playback = {
					packageId,
					contentHash: loaded.descriptor.contentHash,
					audio,
					closeFx: Scope.close(scope, Exit.void),
				};
				current = playback;
				return playback;
			}).pipe(
				Effect.provideService(Scope.Scope, scope),
				Effect.onError(() => Scope.close(scope, Exit.void)),
				// Media callbacks can outlive the route or Game that selected this mixer.
				Effect.updateContext((context: Context.Context<never>) =>
					Context.omit(Tracer.ParentSpan, CurrentStackFrame)(context),
				),
			);
		});
	return {
		selectFx: Effect.fn("PackageAudio.selectFx")((packageId) =>
			Effect.gen(function* () {
				const request = ++generation;
				yield* gate.withPermits(1)(
					Effect.gen(function* () {
						if (closed || request !== generation) return;
						if (packageId === null) return yield* closeCurrentFx;
						yield* prepareFx(packageId, request);
						unlockFn();
					}),
				);
			}),
		),
		acquireFx: Effect.fn("PackageAudio.acquireFx")((identity) =>
			Effect.gen(function* () {
				const request = ++generation;
				return yield* gate.withPermits(1)(
					Effect.gen(function* () {
						const playback = yield* prepareFx(
							identity.packageId,
							request,
							identity.contentHash,
						);
						if (claim !== undefined) {
							claim = undefined;
							yield* playback.audio.releaseSessionFx;
						}
						const token = Symbol();
						claim = token;
						const admittedFx = <E>(effect: Effect.Effect<void, E>) =>
							Effect.suspend(() =>
								!closed && current === playback && claim === token
									? effect
									: Effect.void,
							);
						const audio = playback.audio;
						const closeFx = yield* Effect.cached(
							Effect.suspend(() => {
								if (current !== playback || claim !== token) return Effect.void;
								claim = undefined;
								return audio.releaseSessionFx;
							}),
						);
						return {
							prepareFx: admittedFx(audio.prepareFx),
							unlockFx: admittedFx(audio.unlockFx),
							playFx: (cues) => admittedFx(audio.playFx(cues)),
							setPlaylistFx: (uid) => admittedFx(audio.setPlaylistFx(uid)),
							setSoundFx: (sound) => admittedFx(audio.setSoundFx(sound)),
							releaseSessionFx: admittedFx(audio.releaseSessionFx),
							closeFx,
						} satisfies createGameAudioRuntimeFx.Result;
					}),
				);
			}),
		),
	} satisfies PackageAudio;
});
