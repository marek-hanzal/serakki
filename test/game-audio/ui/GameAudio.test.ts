import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Cause, Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { type ReactNode, Suspense, act, createElement, startTransition, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import type { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";
import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import type { GameEventBatchSchema } from "~/game-event/schema/GameEventBatchSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { testGameRuntime } from "~test/support/testGameRuntime";

const createSessionAtomFn = () =>
	Atom.make<CommittedTransitionSchema.Type>({
		sequence: 0,
		previousRuntime: null,
		runtime: testGameRuntime,
		events: [],
	});

const eventState = (() => {
	const listeners = new Set<
		(transition: CommittedTransitionSchema.Type) => void | PromiseLike<void>
	>();
	let snapshot: RuntimeSchema.Type = testGameRuntime;
	const transitionFn = (events: GameEventBatchSchema.Type["events"]) => ({
		sequence: 1,
		previousRuntime: snapshot,
		runtime: snapshot,
		events,
	});
	const state = {
		get listener(): ((batch: GameEventBatchSchema.Type) => void | PromiseLike<void>) | null {
			const captured = [
				...listeners,
			];
			return captured.length === 0
				? null
				: (batch) => {
						for (const listenerFn of captured) listenerFn(transitionFn(batch.events));
					};
		},
		resetFn: () => {
			listeners.clear();
			snapshot = testGameRuntime;
		},
		publishFn: (runtime: RuntimeSchema.Type) => {
			snapshot = runtime;
			for (const listenerFn of listeners) listenerFn(transitionFn([]));
		},
		game: {
			id: "game:first",
			presentation: Effect.runSync(createGamePresentationFx()),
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
		listenerFn({
			sequence: 0,
			previousRuntime: null,
			runtime: snapshot,
			events: [
				{
					type: "job:started",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					itemUid: "producer",
					jobId: "job:replayed",
					ownerItemId: "runtime:producer",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:1",
					}),
				},
			],
		});
		listeners.add(listenerFn);
		return () => {
			listeners.delete(listenerFn);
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
	const setPlaylist = vi.fn();
	const close = vi.fn();
	const audio = {
		prepareFx: prepareFx ?? Effect.sync(() => prepare()),
		unlockFx: unlockFx ?? Effect.sync(() => unlock()),
		playFx: playFx ?? ((cues) => Effect.sync(() => play(cues))),
		requestDetailMusicFx: (resourceUid) => Effect.sync(() => requestDetailMusic(resourceUid)),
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
		requestDetailMusic,
		setPlaylist,
		audio,
		unlock,
	};
};

const jobStartedBatch = {
	events: [
		{
			type: GameEventEnumSchema.enum.JobStarted,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			itemUid: "producer",
			jobId: "job:1",
			ownerItemId: "runtime:producer",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:1",
			}),
		},
	],
} satisfies GameEventBatchSchema.Type;

const jobCompletedBatch = {
	events: [
		{
			type: GameEventEnumSchema.enum.JobCompleted,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			itemUid: "producer",
			jobId: "job:2",
			ownerItemId: "runtime:producer",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:1",
			}),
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

	it("optimistically unlocks on mount, retries from local input, and plays transient event batches", async () => {
		eventState.publishFn({
			...testGameRuntime,
			currentPlaylistUid: "forest",
		});
		const harness = createAudioHarness();
		createGameAudioRuntimeFxMock.mockImplementation(() => Effect.succeed(harness.audio));
		await renderAudio();
		expect(createGameAudioRuntimeFxMock).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(harness.prepare).toHaveBeenCalledOnce());
		await vi.waitFor(() => expect(harness.unlock).toHaveBeenCalledOnce());
		expect(harness.setPlaylist).toHaveBeenCalledWith("forest");
		expect(harness.setPlaylist.mock.invocationCallOrder[0]!).toBeLessThan(
			harness.unlock.mock.invocationCallOrder[0]!,
		);
		expect(harness.play).not.toHaveBeenCalled();
		eventState.publishFn({
			...testGameRuntime,
			currentPlaylistUid: "cave",
		});
		expect(harness.setPlaylist).toHaveBeenLastCalledWith("cave");
		expect(harness.play).not.toHaveBeenCalled();

		window.dispatchEvent(new Event("pointerdown"));
		await vi.waitFor(() => expect(harness.unlock).toHaveBeenCalledTimes(2));

		const listener = eventState.listener;
		if (listener === null) throw new Error("Missing game audio event listener.");
		const moved = {
			type: GameEventEnumSchema.enum.ItemMoved,
			itemId: "runtime:walker",
			itemUid: "walker",
			previousLocation: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 0,
					y: 0,
				},
			},
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 1,
					y: 0,
				},
			},
		} satisfies GameEventSchema.Type;
		const placed = {
			...moved,
			type: GameEventEnumSchema.enum.ItemPlaced,
			originItemId: moved.itemId,
		} satisfies GameEventSchema.Type;
		listener({
			events: [
				moved,
				placed,
			],
		});
		await vi.waitFor(() => expect(harness.play).toHaveBeenCalledOnce());
		expect(harness.play).toHaveBeenLastCalledWith([
			{
				event: GameEventEnumSchema.enum.ItemMoved,
				strength: 1,
			},
		]);
		listener({
			events: [
				moved,
				placed,
				{
					...placed,
					itemId: "runtime:independent",
				},
			],
		});
		await vi.waitFor(() => expect(harness.play).toHaveBeenCalledTimes(2));
		expect(harness.play).toHaveBeenLastCalledWith([
			{
				event: GameEventEnumSchema.enum.ItemMoved,
				strength: 1,
			},
			{
				event: GameEventEnumSchema.enum.ItemPlaced,
				strength: 1,
			},
		]);
		listener({
			events: [
				moved,
				{
					type: GameEventEnumSchema.enum.ItemInteracted,
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					sourceItemId: moved.itemId,
					sourceItemUid: moved.itemUid,
					targetItemId: "runtime:target",
					targetItemUid: "target",
					via: "move",
					targetLocation: moved.location,
					on: "apply" as const,
					interactionUid: "interaction:test",
				},
				{
					...placed,
					originItemId: "runtime:target",
					location: moved.previousLocation,
				},
			],
		});
		await vi.waitFor(() => expect(harness.play).toHaveBeenCalledTimes(3));
		expect(harness.play).toHaveBeenLastCalledWith([
			{
				event: GameEventEnumSchema.enum.ItemMoved,
				strength: 1,
			},
			{
				event: GameEventEnumSchema.enum.ItemInteracted,
				strength: 2,
			},
		]);
	});

	it("rejects a retained detail-music control after unmount", async () => {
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
		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		control.requestDetailMusicFn("stale");
		expect(harness.requestDetailMusic).toHaveBeenCalledOnce();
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
