// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Cause, Deferred, Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { type ReactNode, Suspense, act, createElement, startTransition, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import type { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";
import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import type { GameEventBatchSchema } from "~/game-event/schema/GameEventBatchSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { testGameRuntime } from "~test/support/testGameRuntime";

const createSessionAtomFn = () =>
	Atom.make<CommittedTransitionSchema.Type>({
		sequence: 0,
		previousRuntime: null,
		runtime: testGameRuntime,
		events: [],
	});

const eventState = (() => {
	let listener: ((batch: GameEventBatchSchema.Type) => void | PromiseLike<void>) | null = null;
	const state = {
		get listener(): ((batch: GameEventBatchSchema.Type) => void | PromiseLike<void>) | null {
			return listener;
		},
		set listener(next:
			| ((batch: GameEventBatchSchema.Type) => void | PromiseLike<void>)
			| null) {
			listener = next;
		},
		game: {
			id: "game:first",
			committedTransitionAtom: createSessionAtomFn(),
			config: {
				itemById: new Map(),
			},
			subscribeTransitionsFn:
				(
					_listenerFn: (
						transition: CommittedTransitionSchema.Type,
					) => void | PromiseLike<void>,
				): (() => void) =>
				() =>
					undefined,
		},
	};
	state.game.subscribeTransitionsFn = (listenerFn) => {
		const runtime = testGameRuntime;
		listenerFn({
			sequence: 0,
			previousRuntime: null,
			runtime,
			events: [
				{
					type: "job:started",
					space: 0,
					itemUid: "producer",
					jobId: "job:replayed",
					ownerItemId: "runtime:producer",
					lineUid: "line:1",
				},
			],
		});
		state.listener = (batch) =>
			listenerFn({
				sequence: 1,
				previousRuntime: runtime,
				runtime,
				events: batch.events,
			});
		return () => {
			state.listener = null;
		};
	};
	return state;
})();

vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => eventState.game,
}));

const createGameAudioRuntimeFxMock = vi.hoisted(() => vi.fn());

vi.mock("~/game-audio/fx/createGameAudioRuntimeFx", () => ({
	createGameAudioRuntimeFx: () => createGameAudioRuntimeFxMock(),
}));

import { GameAudio } from "~/game-audio/ui/GameAudio";
import { useGameAudioControl } from "~/game-audio/ui/useGameAudioControl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];

beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());

const createAudioHarness = ({
	closeFx,
	playFx,
	prepareFx,
	setSoundFx,
	unlockFx,
}: {
	readonly closeFx?: Effect.Effect<void, unknown>;
	readonly playFx?: createGameAudioRuntimeFx.Result["playFx"];
	readonly prepareFx?: Effect.Effect<void, unknown>;
	readonly setSoundFx?: createGameAudioRuntimeFx.Result["setSoundFx"];
	readonly unlockFx?: Effect.Effect<void, unknown>;
} = {}) => {
	const prepare = vi.fn();
	const unlock = vi.fn();
	const play = vi.fn();
	const setSound = vi.fn();
	const requestDetailMusic = vi.fn();
	const close = vi.fn();
	const audio = {
		prepareFx: prepareFx ?? Effect.sync(() => prepare()),
		unlockFx: unlockFx ?? Effect.sync(() => unlock()),
		playFx: playFx ?? ((cues) => Effect.sync(() => play(cues))),
		requestDetailMusicFx: (resourceUid) => Effect.sync(() => requestDetailMusic(resourceUid)),
		setSoundFx: setSoundFx ?? ((sound) => Effect.sync(() => setSound(sound))),
		closeFx: closeFx ?? Effect.sync(() => close()),
	} satisfies createGameAudioRuntimeFx.Result;

	return {
		close,
		play,
		prepare,
		setSound,
		requestDetailMusic,
		audio,
		unlock,
	};
};

const jobStartedBatch = {
	events: [
		{
			type: GameEventEnumSchema.enum.JobStarted,
			space: 0,
			itemUid: "producer",
			jobId: "job:1",
			ownerItemId: "runtime:producer",
			lineUid: "line:1",
		},
	],
} satisfies GameEventBatchSchema.Type;

const jobCompletedBatch = {
	events: [
		{
			type: GameEventEnumSchema.enum.JobCompleted,
			space: 0,
			itemUid: "producer",
			jobId: "job:2",
			ownerItemId: "runtime:producer",
			lineUid: "line:1",
		},
	],
} satisfies GameEventBatchSchema.Type;

const makeRegistry = () => {
	const registry = AtomRegistry.make({
		defaultIdleTTL: 400,
		scheduleTask,
	});
	registries.push(registry);
	return registry;
};

const AudioControlProbe = ({
	onControlFn,
}: {
	readonly onControlFn: (control: GameAudioControl) => void;
}) => {
	const control = useGameAudioControl();
	useEffect(
		() => onControlFn(control),
		[
			control,
			onControlFn,
		],
	);
	return null;
};

const renderAudio = async ({
	children,
	registry = makeRegistry(),
}: {
	readonly children?: ReactNode;
	readonly registry?: AtomRegistry.AtomRegistry;
} = {}) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const render = () =>
		root.render(
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(GameAudio, null, children),
			),
		);
	await act(async () => render());
	return {
		registry,
		render,
		root,
	};
};

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	eventState.game = {
		...eventState.game,
		id: "game:first",
		config: {
			itemById: new Map(),
		},
	};
	eventState.listener = null;
	document.body.replaceChildren();
	createGameAudioRuntimeFxMock.mockReset();
	vi.restoreAllMocks();
});

describe("GameAudio", () => {
	it("projects canonical sound changes before React rerenders without recreating audio", async () => {
		const harness = createAudioHarness();
		createGameAudioRuntimeFxMock.mockImplementation(() => Effect.succeed(harness.audio));
		const { registry } = await renderAudio();
		await vi.waitFor(() => expect(harness.prepare).toHaveBeenCalledOnce());
		const mix = {
			master: 0,
			music: 20,
			sfx: 30,
		};
		await act(async () => {
			registry.set(SoundSettingsAtom, mix);
			expect(harness.setSound).toHaveBeenLastCalledWith(mix);
		});
		expect(createGameAudioRuntimeFxMock).toHaveBeenCalledOnce();
	});

	it("isolates a native sound defect from the canonical settings writer and preserves its Cause", async () => {
		const defect = new Error("AudioParam failed");
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const harness = createAudioHarness({
			setSoundFx: (sound) => (sound.master === 0 ? Effect.die(defect) : Effect.void),
		});
		createGameAudioRuntimeFxMock.mockImplementation(() => Effect.succeed(harness.audio));
		const { registry } = await renderAudio();
		const mix = {
			master: 0,
			music: 20,
			sfx: 30,
		};
		await act(async () => {
			expect(() => registry.set(SoundSettingsAtom, mix)).not.toThrow();
		});
		expect(registry.get(SoundSettingsAtom)).toEqual(mix);
		expect(consoleError).toHaveBeenCalledWith(
			"Serakki game audio sound update failed; gameplay continues.",
			Cause.die(defect),
		);
		expect(createGameAudioRuntimeFxMock).toHaveBeenCalledOnce();
		expect(harness.close).not.toHaveBeenCalled();
	});

	it("retires the sound observer before closing audio, including retained callbacks", async () => {
		const harness = createAudioHarness();
		createGameAudioRuntimeFxMock.mockImplementation(() => Effect.succeed(harness.audio));
		const registry = makeRegistry();
		const subscribe = vi.spyOn(registry, "subscribe");
		const { root } = await renderAudio({
			registry,
		});
		const callback = subscribe.mock.calls.find(([atom]) => atom === SoundSettingsAtom)?.[1];
		if (callback === undefined) throw new Error("Missing sound observer.");
		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		expect(harness.close).toHaveBeenCalledOnce();
		harness.setSound.mockClear();
		await act(async () => {
			registry.set(SoundSettingsAtom, {
				master: 0,
				music: 0,
				sfx: 0,
			});
			callback(registry.get(SoundSettingsAtom));
		});
		expect(harness.setSound).not.toHaveBeenCalled();
	});

	it("adopts the latest canonical mix when delayed audio acquisition finishes", async () => {
		const ready = Effect.runSync(Deferred.make<void>());
		const harness = createAudioHarness();
		createGameAudioRuntimeFxMock.mockImplementation(() =>
			Deferred.await(ready).pipe(Effect.as(harness.audio)),
		);
		const { registry } = await renderAudio();
		await act(async () => {
			registry.set(SoundSettingsAtom, {
				master: 30,
				music: 40,
				sfx: 50,
			});
			registry.set(SoundSettingsAtom, {
				master: 0,
				music: 5,
				sfx: 10,
			});
			Effect.runSync(Deferred.succeed(ready, undefined));
		});
		await vi.waitFor(() => expect(harness.prepare).toHaveBeenCalledOnce());
		expect(harness.setSound.mock.calls.every(([sound]) => sound.master === 0)).toBe(true);
		expect(harness.setSound).toHaveBeenLastCalledWith({
			master: 0,
			music: 5,
			sfx: 10,
		});
	});

	it("retains the exact mixer and committed-event subscription across a metadata wrapper", async () => {
		const harness = createAudioHarness();
		createGameAudioRuntimeFxMock.mockImplementation(() => Effect.succeed(harness.audio));
		const { render } = await renderAudio();
		const listener = eventState.listener;
		eventState.game = {
			...eventState.game,
		};
		await act(async () => render());
		expect(createGameAudioRuntimeFxMock).toHaveBeenCalledOnce();
		expect(harness.close).not.toHaveBeenCalled();
		expect(eventState.listener).toBe(listener);
	});

	it("optimistically unlocks on mount, retries from local input, and plays transient event batches", async () => {
		const harness = createAudioHarness();
		createGameAudioRuntimeFxMock.mockImplementation(() => Effect.succeed(harness.audio));
		const { root } = await renderAudio();
		expect(createGameAudioRuntimeFxMock).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(harness.prepare).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(harness.unlock).toHaveBeenCalledOnce());
		expect(harness.play).not.toHaveBeenCalled();

		window.dispatchEvent(new Event("pointerdown"));
		await vi.waitFor(() => expect(harness.unlock).toHaveBeenCalledTimes(2));

		const listener = eventState.listener;
		if (listener === null) throw new Error("Missing game audio event listener.");
		listener(jobStartedBatch);
		await vi.waitFor(() =>
			expect(harness.play).toHaveBeenCalledWith([
				{
					event: GameEventEnumSchema.enum.JobStarted,
					strength: 1,
				},
			]),
		);

		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		await vi.waitFor(() => expect(harness.close).toHaveBeenCalledOnce());
	});

	it("routes detail music changes and ignores the stale control after unmount", async () => {
		const harness = createAudioHarness();
		createGameAudioRuntimeFxMock.mockImplementation(() => Effect.succeed(harness.audio));
		let control: GameAudioControl | undefined;
		const { root } = await renderAudio({
			children: createElement(AudioControlProbe, {
				onControlFn: (next) => {
					control = next;
				},
			}),
		});
		if (control === undefined) throw new Error("Missing Game audio control.");
		control.requestDetailMusicFn("b");
		await vi.waitFor(() => expect(harness.requestDetailMusic).toHaveBeenLastCalledWith("b"));
		control.requestDetailMusicFn("c");
		await vi.waitFor(() => expect(harness.requestDetailMusic).toHaveBeenLastCalledWith("c"));
		control.requestDetailMusicFn(undefined);
		await vi.waitFor(() =>
			expect(harness.requestDetailMusic).toHaveBeenLastCalledWith(undefined),
		);
		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		control.requestDetailMusicFn("stale");
		expect(harness.requestDetailMusic).toHaveBeenCalledTimes(3);
	});

	it("replaces the exact Game resource, closes the old audio, and routes later batches only to the new audio", async () => {
		const first = createAudioHarness();
		const second = createAudioHarness();
		const synths = [
			first.audio,
			second.audio,
		];
		let synthIndex = 0;
		createGameAudioRuntimeFxMock.mockImplementation(() =>
			Effect.succeed(synths[synthIndex++] ?? second.audio),
		);
		const { render } = await renderAudio();

		eventState.game = {
			...eventState.game,
			id: "game:second",
			committedTransitionAtom: createSessionAtomFn(),
			config: {
				itemById: new Map(),
			},
		};
		await act(async () => render());

		await vi.waitFor(() => expect(first.close).toHaveBeenCalledOnce());
		expect(createGameAudioRuntimeFxMock).toHaveBeenCalledTimes(2);

		const listener = eventState.listener;
		if (listener === null) throw new Error("Missing game audio event listener.");
		listener(jobCompletedBatch);
		await vi.waitFor(() => expect(second.play).toHaveBeenCalledOnce());
		expect(first.play).not.toHaveBeenCalled();
	});

	it("keeps the committed audio owner during an abandoned concurrent render", async () => {
		const committed = createAudioHarness();
		const abandoned = createAudioHarness();
		const synths = [
			committed.audio,
			abandoned.audio,
		];
		let synthIndex = 0;
		createGameAudioRuntimeFxMock.mockImplementation(() =>
			Effect.succeed(synths[synthIndex++] ?? abandoned.audio),
		);
		const never = new Promise<void>(() => undefined);
		const SuspendOnDemand = ({ suspend }: { readonly suspend: boolean }) => {
			if (suspend) throw never;
			return null;
		};
		const registry = makeRegistry();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(
						Suspense,
						{
							fallback: null,
						},
						createElement(GameAudio),
						createElement(SuspendOnDemand, {
							suspend: false,
						}),
					),
				),
			);
		});
		const committedListener = eventState.listener;
		if (committedListener === null) throw new Error("Missing committed audio event listener.");

		eventState.game = {
			...eventState.game,
			id: "game:abandoned",
			committedTransitionAtom: createSessionAtomFn(),
			config: {
				itemById: new Map(),
			},
		};
		await act(async () => {
			startTransition(() => {
				root.render(
					createElement(
						RegistryContext.Provider,
						{
							value: registry,
						},
						createElement(
							Suspense,
							{
								fallback: null,
							},
							createElement(GameAudio),
							createElement(SuspendOnDemand, {
								suspend: true,
							}),
						),
					),
				);
			});
			await Promise.resolve();
		});

		expect(createGameAudioRuntimeFxMock).toHaveBeenCalledOnce();
		committedListener(jobStartedBatch);
		await vi.waitFor(() => expect(committed.play).toHaveBeenCalledOnce());
		expect(abandoned.play).not.toHaveBeenCalled();
	});

	it("keeps unlock, batch, and disposal failures isolated with the existing diagnostics", async () => {
		const unlockError = new Error("unlock failed");
		const playError = new Error("play failed");
		const closeError = new Error("close failed");
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const harness = createAudioHarness({
			unlockFx: Effect.fail(unlockError),
			playFx: () => Effect.die(playError),
			closeFx: Effect.fail(closeError),
		});
		createGameAudioRuntimeFxMock.mockImplementation(() => Effect.succeed(harness.audio));
		const { root } = await renderAudio();

		window.dispatchEvent(new Event("pointerdown"));
		const listener = eventState.listener;
		if (listener === null) throw new Error("Missing game audio event listener.");
		listener(jobStartedBatch);
		await vi.waitFor(() => {
			expect(consoleError).toHaveBeenCalledWith(
				"Serakki game audio unlock failed; gameplay continues.",
				unlockError,
			);
			expect(consoleError).toHaveBeenCalledWith(
				"Serakki game audio batch failed; gameplay continues.",
				Cause.die(playError),
			);
		});

		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		await vi.waitFor(() =>
			expect(consoleError).toHaveBeenCalledWith(
				"Serakki game audio disposal failed; gameplay continues.",
				closeError,
			),
		);
	});
});
