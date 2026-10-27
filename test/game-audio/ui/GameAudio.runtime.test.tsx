// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Context, Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import { PresentationSfxEventEnumSchema } from "~/sfx-event/schema/PresentationSfxEventEnumSchema";

const HostAudio = Context.Service<object>("GameAudio.runtime-test.host");
const selectedHost = {};
const observed: {
	acquired: object | undefined;
	prepared: object | undefined;
	playing: object | undefined;
	interrupted: number;
	closed: number;
	hostReleased: boolean;
} = {
	acquired: undefined,
	prepared: undefined,
	playing: undefined,
	interrupted: 0,
	closed: 0,
	hostReleased: false,
};

vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => ({
		presentation: Effect.runSync(createGamePresentationFx()),
		config: {
			itemById: new Map(),
		},
		subscribeTransitionsFn: () => () => undefined,
	}),
}));
vi.mock("~/game-audio/fx/createGameAudioRuntimeFx", () => ({
	createGameAudioRuntimeFx: () =>
		Effect.gen(function* () {
			observed.acquired = yield* HostAudio;
			return {
				prepareFx: Effect.gen(function* () {
					observed.prepared = yield* HostAudio;
				}),
				unlockFx: Effect.void,
				playFx: () =>
					Effect.gen(function* () {
						observed.playing = yield* HostAudio;
						yield* Effect.never;
					}).pipe(Effect.onInterrupt(() => Effect.sync(() => observed.interrupted++))),
				requestDetailMusicFx: () => Effect.void,
				setPlaylistFx: () => Effect.void,
				setSoundFx: () => Effect.void,
				closeFx: Effect.sync(() => {
					expect(observed.hostReleased).toBe(false);
					observed.closed++;
				}),
			};
		}),
}));

import { GameAudio } from "~/game-audio/ui/GameAudio";
import { useGameAudioControl } from "~/game-audio/ui/useGameAudioControl";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("borrows the selected host for acquisition and commands, then joins audio cleanup before releasing that host", async () => {
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.effect(
				HostAudio,
				Effect.acquireRelease(Effect.succeed(selectedHost), () =>
					Effect.sync(() => {
						observed.hostReleased = true;
					}),
				),
			),
		),
	);
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const root = createRoot(document.createElement("div"));
	let control: GameAudioControl | undefined;
	const Probe = () => {
		const audio = useGameAudioControl();
		useEffect(() => {
			control = audio;
		}, [
			audio,
		]);
		return null;
	};
	try {
		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(GameAudio, null, createElement(Probe)),
				),
			);
		});
		await vi.waitFor(() => expect(observed.prepared).toBe(selectedHost));
		expect(observed.acquired).toBe(selectedHost);
		if (control === undefined) throw new Error("Missing mounted audio control.");
		control.playSfxEventFn(PresentationSfxEventEnumSchema.enum.ItemDetailOpened);
		await vi.waitFor(() => expect(observed.playing).toBe(selectedHost));

		await RendererRuntime.dispose();
		expect(observed.interrupted).toBe(1);
		expect(observed.closed).toBe(1);
		expect(observed.hostReleased).toBe(true);
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
		await RendererRuntime.dispose();
	}
});
