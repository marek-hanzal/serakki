// @vitest-environment jsdom
import { Cause, Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, expect, it, vi } from "vitest";
import type { createGameAudioRuntimeFx } from "~/game-audio/fx/createGameAudioRuntimeFx";
import { SoundSettingsAtom } from "~/settings/atom/SoundSettingsAtom";

const mixer = vi.hoisted(() => ({
	setSound: vi.fn(),
	unlock: vi.fn(),
	close: vi.fn(),
	soundDefect: new Error("AudioParam failed"),
}));

vi.mock("~/game-audio/fx/createGameAudioRuntimeFx", () => ({
	createGameAudioRuntimeFx: () =>
		Effect.succeed({
			unlockFx: Effect.sync(() => mixer.unlock()),
			playFx: () => Effect.void,
			setPlaylistFx: () => Effect.void,
			setSoundFx: (sound) =>
				sound.master === 0
					? Effect.die(mixer.soundDefect)
					: Effect.sync(() => mixer.setSound(sound)),
			releaseSessionFx: Effect.void,
			closeFx: Effect.sync(() => mixer.close()),
		} satisfies createGameAudioRuntimeFx.Result),
}));

import { createStudioGameAudioFx } from "~studio/studio-board/fx/createStudioGameAudioFx";

afterEach(() => {
	vi.clearAllMocks();
	vi.restoreAllMocks();
});

const acquireFn = (registry: AtomRegistry.AtomRegistry) =>
	Effect.runSync(
		createStudioGameAudioFx({
			config: {},
			resources: [],
			getResourceUrlFn: () => {
				throw new Error("The mocked mixer resolves no media.");
			},
		}).pipe(
			Effect.provideService(AtomRegistry.AtomRegistry, registry),
		),
	);

it("follows sound and input unlock, isolates sound defects, and retires its observers before closing", async () => {
	const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
	const registry = AtomRegistry.make();
	const lease = acquireFn(registry);
	expect(mixer.setSound).toHaveBeenCalledOnce();
	expect(mixer.unlock).not.toHaveBeenCalled();
	window.dispatchEvent(new Event("pointerdown"));
	await vi.waitFor(() => expect(mixer.unlock).toHaveBeenCalledOnce());
	expect(() =>
		registry.set(SoundSettingsAtom, {
			master: 0,
			music: 20,
			sfx: 30,
		}),
	).not.toThrow();
	const logged = consoleError.mock.calls[0]?.[1];
	expect(Cause.isCause(logged) && Cause.squash(logged)).toBe(mixer.soundDefect);
	Effect.runSync(lease.closeFx);
	expect(mixer.close).toHaveBeenCalledOnce();
	registry.set(SoundSettingsAtom, {
		master: 50,
		music: 20,
		sfx: 30,
	});
	window.dispatchEvent(new Event("keydown"));
	await Promise.resolve();
	expect(mixer.setSound).toHaveBeenCalledOnce();
	expect(mixer.unlock).toHaveBeenCalledOnce();
	registry.dispose();
});
