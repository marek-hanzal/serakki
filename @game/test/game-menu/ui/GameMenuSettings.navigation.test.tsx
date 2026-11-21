// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { expect, it, vi } from "vitest";
import { SettingsCommandAtom } from "~/settings/atom/SettingsCommandAtom";
import { SoundSettingsAtom } from "~/settings/atom/SoundSettingsAtom";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import {
	gameIdentity,
	renderSettingsFn,
	updatePreferencesFn,
} from "./GameMenuSettings.navigation.test/fixture";

vi.mock("motion/react", async () => import("~test/primitive/support/motionReactMock"));
import type { useSettingsModel } from "~/settings/ui/useSettingsModel";
import type { usePlayerSettings } from "~/settings/ui/usePlayerSettings";

let model: useSettingsModel.Output | undefined;
let player: usePlayerSettings.Output | undefined;
vi.mock("~/settings/ui/ModelProvider", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/settings/ui/ModelProvider")>();
	return {
		ModelProvider: (props: ComponentProps<typeof original.ModelProvider>) => {
			model = props.model;
			return <original.ModelProvider {...props} />;
		},
	};
});
vi.mock("~/settings/ui/usePlayerSettings", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/settings/ui/usePlayerSettings")>();
	return {
		usePlayerSettings: () => {
			player = original.usePlayerSettings();
			return player;
		},
	};
});
const readModelFn = () => {
	if (!model) throw new Error("Expected mounted Cloud Settings.");
	return model;
};
const readPlayerFn = () => {
	if (!player) throw new Error("Expected mounted Game Settings.");
	return player;
};

it.each([
	"Back",
	"Escape",
])("does not let %s replace another accepted navigation", async (action) => {
	const f = await renderSettingsFn();
	const retained = readModelFn();
	const departure = await f.departFn();
	try {
		expect(f.router.state.status).toBe("pending");
		const calls = f.commitFn.mock.calls.length;
		const escape = new KeyboardEvent("keydown", {
			key: "Escape",
			cancelable: true,
		});
		await act(async () => {
			if (action === "Back") retained.goBackFn();
			else window.dispatchEvent(escape);
		});
		expect(f.commitFn).toHaveBeenCalledTimes(calls);
		expect(f.closeFn).not.toHaveBeenCalled();
		expect(escape.defaultPrevented).toBe(false);
		expect(f.registry.get(SettingsCommandAtom)).toEqual({
			kind: "idle",
		});
	} finally {
		f.gate.resolve();
		await act(async () => {
			await departure.settled;
		});
	}
	expect(f.router.state.resolvedLocation?.pathname).toBe("/games");
});

it("writes browser preferences without native services and rejects retained input during another navigation", async () => {
	const f = await renderSettingsFn();
	const retained = readModelFn();
	const retainedPlayer = readPlayerFn();
	const location = f.router.state.location.href;
	const board = f.container.querySelector('[data-ui="Board"]');
	await act(async () => {
		retained.setSoundVolumeFn("master", 35);
		retainedPlayer.setGameLanguageFn("cs");
	});
	await vi.waitFor(() => {
		expect(updatePreferencesFn).toHaveBeenCalledWith({
			sound: {
				master: 35,
			},
		});
		expect(updatePreferencesFn).toHaveBeenCalledWith({
			language: "cs",
		});
	});
	expect(f.registry.get(GameLanguageAtom)).toBe("cs");
	expect(f.router.state.location.href).toBe(location);
	expect(f.container.querySelector('[data-ui="Board"]')).toBe(board);
	await act(async () => readModelFn().goBackFn());
	await vi.waitFor(() => expect(f.closeFn).toHaveBeenCalledOnce());
	expect(f.router.state.location.href).toBe(location);
	updatePreferencesFn.mockClear();
	const before = f.registry.get(SoundSettingsAtom);
	const languageBefore = f.registry.get(GameLanguageAtom);
	const departure = await f.departFn();
	try {
		const cheat = f.container.querySelector<HTMLInputElement>(
			'[data-ui="SettingsCheatAvailability"] input',
		);
		const simpleMode = f.container.querySelector<HTMLInputElement>(
			'[data-ui="SettingsSimpleMode"] input',
		);
		const language = f.container.querySelector<HTMLButtonElement>(
			'[data-action="choose language"]',
		);
		const back = f.container.querySelector<HTMLButtonElement>('[data-action="go back"]');
		if (!cheat || !simpleMode || !language || !back)
			throw new Error("Expected retained Settings controls.");
		expect(cheat.disabled).toBe(true);
		expect(simpleMode.disabled).toBe(true);
		expect(language.disabled).toBe(true);
		expect(back.disabled).toBe(true);
		await act(async () => {
			cheat.click();
			simpleMode.click();
			retainedPlayer.setCheatToolsAvailableFn(true);
			retained.setSoundVolumeFn("master", 35);
			retainedPlayer.setGameLanguageFn("cs");
		});
		expect(updatePreferencesFn).not.toHaveBeenCalled();
		expect(gameIdentity.requestFn).not.toHaveBeenCalled();
		expect(f.registry.get(GameLanguageAtom)).toBe(languageBefore);
		expect(f.registry.get(SoundSettingsAtom)).toBe(before);
	} finally {
		f.gate.resolve();
		await act(async () => {
			await departure.settled;
		});
	}
});

it("keeps a refused close usable and retires an acknowledged close before retained input", async () => {
	const f = await renderSettingsFn(true);
	expect(f.container.querySelector('[data-ui="GameMenuSettings"]')).not.toBeNull();
	const retained = readModelFn();
	f.closeFn.mockReturnValueOnce(false);
	await act(async () => retained.goBackFn());
	expect(f.registry.get(SettingsCommandAtom)).toEqual({
		kind: "idle",
	});
	expect(f.closeFn).toHaveBeenCalledOnce();
	expect(f.container.querySelector('[data-ui="GameMenuSettings"]')).not.toBeNull();
	await act(async () => readModelFn().setSoundVolumeFn("master", 20));
	await vi.waitFor(() =>
		expect(updatePreferencesFn).toHaveBeenCalledExactlyOnceWith({
			sound: {
				master: 20,
			},
		}),
	);
	expect(f.container.querySelector('[data-ui="GameMenuSettings"]')).not.toBeNull();
	const accepted = readModelFn();
	await act(async () => {
		accepted.goBackFn();
		accepted.setSoundVolumeFn("master", 35);
	});
	expect(f.closeFn).toHaveBeenCalledTimes(2);
	expect(f.container.querySelector('[data-ui="GameMenuSettings"]')).toBeNull();
	expect(updatePreferencesFn).toHaveBeenCalledExactlyOnceWith({
		sound: {
			master: 20,
		},
	});
});
