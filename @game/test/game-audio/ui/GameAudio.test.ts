// long-file: 587 lines; one React harness drives GameAudio cue routing and exact-session lifecycle tests.
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Cause, Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { type ReactNode, Suspense, act, createElement, startTransition, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import { createGameWorkerClientFixture } from "~test/game-presentation/support/createGameWorkerClientFixture";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import type { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";
import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";

const AudioPlaylistUids = {
	forest: 101,
	cave: 102,
} as const;

const eventState = (() => {
	const fixture = createGameWorkerClientFixture();
	const listeners = new Set<() => void>();
	const statusListeners = new Set<() => void>();
	let view = fixture.client.getViewFn();
	let status = fixture.client.getStatusFn();
	let boardObservationRevision: number | null = 0;
	const config: Pick<GameConfig, "itemById" | "sfx"> = {
		itemById: new Map(),
	};
	const state = {
		get listener() {
			const captured = [
				...listeners,
			];
			return captured.length === 0
				? null
				: (
						hints: GameViewSchema.Hint[],
						presentation: "continue" | "reset" = "continue",
						{
							liveCurrentSpaceChanged = null,
							viewRevision = boardObservationRevision ?? view.viewRevision,
						}: {
							readonly liveCurrentSpaceChanged?: GameWorkerClient.View["liveCurrentSpaceChanged"];
							readonly viewRevision?: number;
						} = {},
					) => {
						view = {
							...view,
							publicationId: view.publicationId + 1,
							viewRevision,
							presentation,
							liveCurrentSpaceChanged,
							view: {
								...view.view,
								hints,
							},
						};
						for (const listenerFn of captured) listenerFn();
					};
		},
		resetFn: () => {
			listeners.clear();
			statusListeners.clear();
			view = fixture.client.getViewFn();
			status = fixture.client.getStatusFn();
			boardObservationRevision = 0;
		},
		notifyViewFn: () => {
			for (const listenerFn of listeners) listenerFn();
		},
		setBoardObservationRevisionFn: (revision: number | null) => {
			boardObservationRevision = revision;
		},
		publishFn: (playlistUid: number) => {
			status = {
				...status,
				currentPlaylistUid: playlistUid,
			};
			for (const listenerFn of statusListeners) listenerFn();
		},
		game: {
			...fixture.client,
			sessionId: "game:first",
			presentation: Effect.runSync(createGamePresentationFx()),
			config,
			getViewFn: () => view,
			getBoardObservationRevisionFn: () => boardObservationRevision,
			getStatusFn: () => status,
			subscribeViewFn: (listenerFn: () => void) => {
				listeners.add(listenerFn);
				return () => {
					listeners.delete(listenerFn);
				};
			},
			subscribeStatusFn: (listenerFn: () => void) => {
				statusListeners.add(listenerFn);
				return () => {
					statusListeners.delete(listenerFn);
				};
			},
		},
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
	const setPlaylist = vi.fn();
	const close = vi.fn();
	const audio = {
		prepareFx: prepareFx ?? Effect.sync(() => prepare()),
		unlockFx: unlockFx ?? Effect.sync(() => unlock()),
		playFx: playFx ?? ((cues) => Effect.sync(() => play(cues))),
		setPlaylistFx: (playlistUid) => Effect.sync(() => setPlaylist(playlistUid)),
		releaseSessionFx: Effect.void,
		setSoundFx: setSoundFx ?? ((sound) => Effect.sync(() => setSound(sound))),
		closeFx: closeFx ?? Effect.sync(() => close()),
	} satisfies createGameAudioRuntimeFx.Result;

	return {
		close,
		play,
		prepare,
		setSound,
		setPlaylist,
		audio,
		unlock,
	};
};

const jobStartedBatch: GameViewSchema.Hint[] = [
	{
		kind: "audio",
		sequence: 1,
		space: eventState.game.getStatusFn().currentSpace,
		event: "job:started",
		strength: 1,
	},
];
const jobCompletedBatch: GameViewSchema.Hint[] = [
	{
		kind: "audio",
		sequence: 2,
		space: eventState.game.getStatusFn().currentSpace,
		event: "job:completed",
		strength: 1,
	},
];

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
		sessionId: "game:first",
		config: {
			itemById: new Map(),
		},
	};
	eventState.resetFn();
	document.body.replaceChildren();
	createGameAudioRuntimeFxMock.mockReset();
	vi.restoreAllMocks();
});

describe("GameAudio", () => {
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
		expect(consoleError).toHaveBeenCalledWith(expect.any(String), Cause.die(defect));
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

	it("retains the exact mixer across a metadata wrapper", async () => {
		const harness = createAudioHarness();
		createGameAudioRuntimeFxMock.mockImplementation(() => Effect.succeed(harness.audio));
		const { render } = await renderAudio();
		eventState.game = {
			...eventState.game,
		};
		await act(async () => render());
		expect(createGameAudioRuntimeFxMock).toHaveBeenCalledOnce();
		expect(harness.close).not.toHaveBeenCalled();
	});

	it.each([
		{
			initializedSound: true,
			firstCue: GameEventEnumSchema.enum.SpaceInit,
		},
		{
			initializedSound: false,
			firstCue: GameEventEnumSchema.enum.CurrentSpaceChanged,
		},
	])("plays $firstCue on first live entry", async ({ initializedSound, firstCue }) => {
		eventState.publishFn(AudioPlaylistUids.forest);
		eventState.game = {
			...eventState.game,
			config: {
				...eventState.game.config,
				sfx: {
					events: {
						"current-space:changed": 104,
						...(initializedSound
							? {
									"space:init": 103,
								}
							: {}),
					},
				},
			},
		};
		const harness = createAudioHarness();
		createGameAudioRuntimeFxMock.mockImplementation(() => Effect.succeed(harness.audio));
		await renderAudio();
		await vi.waitFor(() => expect(harness.unlock).toHaveBeenCalledOnce());
		expect(harness.setPlaylist).toHaveBeenCalledWith(AudioPlaylistUids.forest);
		expect(harness.setPlaylist.mock.invocationCallOrder[0]!).toBeLessThan(
			harness.unlock.mock.invocationCallOrder[0]!,
		);
		expect(harness.play).not.toHaveBeenCalled();
		eventState.publishFn(AudioPlaylistUids.cave);
		expect(harness.setPlaylist).toHaveBeenLastCalledWith(AudioPlaylistUids.cave);
		window.dispatchEvent(new Event("pointerdown"));
		await vi.waitFor(() => expect(harness.unlock).toHaveBeenCalledTimes(2));
		const listener = eventState.listener;
		if (listener === null) throw new Error("Missing audio subscription");
		listener(jobStartedBatch, "reset");
		expect(harness.play).not.toHaveBeenCalled();
		listener(jobCompletedBatch);
		await vi.waitFor(() =>
			expect(harness.play).toHaveBeenCalledExactlyOnceWith([
				{
					event: GameEventEnumSchema.enum.JobCompleted,
					strength: 1,
				},
			]),
		);
		listener(jobStartedBatch, "reset", {
			liveCurrentSpaceChanged: {
				sequence: 3,
				initialized: true,
			},
		});
		await vi.waitFor(() => expect(harness.play).toHaveBeenCalledTimes(2));
		expect(harness.play).toHaveBeenLastCalledWith([
			{
				event: firstCue,
				strength: 1,
			},
		]);
		eventState.notifyViewFn();
		expect(harness.play).toHaveBeenCalledTimes(2);
		eventState.setBoardObservationRevisionFn(3);
		listener([], "reset", {
			viewRevision: 2,
			liveCurrentSpaceChanged: {
				sequence: 4,
				initialized: true,
			},
		});
		expect(harness.play).toHaveBeenCalledTimes(2);
		listener([], "reset", {
			liveCurrentSpaceChanged: {
				sequence: 5,
			},
		});
		await vi.waitFor(() => expect(harness.play).toHaveBeenCalledTimes(3));
		expect(harness.play).toHaveBeenLastCalledWith([
			{
				event: GameEventEnumSchema.enum.CurrentSpaceChanged,
				strength: 1,
			},
		]);
		listener([], "reset");
		expect(harness.play).toHaveBeenCalledTimes(3);
	});

	it("rejects a retained SFX control after unmount", async () => {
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
		control.playSfxEventFn("item-detail:opened");
		await vi.waitFor(() =>
			expect(harness.play).toHaveBeenLastCalledWith([
				{
					event: "item-detail:opened",
					strength: 1,
				},
			]),
		);
		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		control.playSfxEventFn("item-detail:closed");
		expect(harness.play).toHaveBeenCalledOnce();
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
			sessionId: "game:second",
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
			sessionId: "game:abandoned",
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
			expect(consoleError).toHaveBeenCalledWith(expect.any(String), unlockError);
			expect(consoleError).toHaveBeenCalledWith(expect.any(String), Cause.die(playError));
		});

		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		await vi.waitFor(() =>
			expect(consoleError).toHaveBeenCalledWith(expect.any(String), closeError),
		);
	});
});
