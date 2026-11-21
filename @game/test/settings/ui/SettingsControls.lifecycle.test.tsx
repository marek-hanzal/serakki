// @vitest-environment jsdom
import { Effect } from "effect";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { act, type ComponentProps } from "react";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import type { useSettingsModel } from "~/settings/ui/useSettingsModel";
import type { usePlayerSettings } from "~/settings/ui/usePlayerSettings";
import { SettingsCommandAtom } from "~/settings/atom/SettingsCommandAtom";
import { SoundSettingsAtom } from "~/settings/atom/SoundSettingsAtom";
import { buttonByText, renderSettings } from "./Settings.test/fixture";

let latest: useSettingsModel.Output | undefined;
let latestPlayer: usePlayerSettings.Output | undefined;
vi.mock("~/settings/ui/ModelProvider", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/settings/ui/ModelProvider")>();
	return {
		...original,
		ModelProvider: (props: ComponentProps<typeof original.ModelProvider>) => {
			latest = props.model;
			return <original.ModelProvider {...props} />;
		},
	};
});
vi.mock("~/settings/ui/usePlayerSettings", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/settings/ui/usePlayerSettings")>();
	return {
		...original,
		usePlayerSettings: () => {
			latestPlayer = original.usePlayerSettings();
			return latestPlayer;
		},
	};
});
/** The mounted Game page's core model and player preference callbacks. */
interface View {
	readonly model: useSettingsModel.Output;
	readonly player: usePlayerSettings.Output;
}
const readViewFn = (): View => {
	if (latest === undefined || latestPlayer === undefined)
		throw new Error("Expected Settings model.");
	return {
		model: latest,
		player: latestPlayer,
	};
};
const changes = [
	{
		name: "window mode",
		invokeFn: ({ model }: View) => {
			if (model.selectWindowModeFn === undefined)
				throw new Error("Expected window capability.");
			model.selectWindowModeFn("bordered");
		},
	},
	{
		name: "cheat availability",
		invokeFn: ({ player }: View) => player.setCheatToolsAvailableFn(true),
	},
	{
		name: "language",
		invokeFn: ({ player }: View) => player.setGameLanguageFn("cs"),
	},
	{
		name: "sound volume",
		invokeFn: ({ model }: View) => model.setSoundVolumeFn("master", 35),
	},
] as const;

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
beforeEach(() => {
	latest = undefined;
	latestPlayer = undefined;
});
afterAll(() => RendererRuntime.dispose());

it.each(changes.slice(1))(
	"retires $name callbacks on Settings leave and rejects them after reentry",
	async ({ name, invokeFn }) => {
		const f = await renderSettings([
			"/settings/game",
		]);
		const old = readViewFn();
		await act(async () => {
			await f.router.navigate({
				to: "/main-menu",
			});
			invokeFn(old);
		});
		await act(async () => {
			await f.router.navigate({
				to: "/settings/game",
			});
			invokeFn(old);
		});
		expect(f.writeWindowMode).not.toHaveBeenCalled();
		expect(f.updatePreferences).not.toHaveBeenCalled();
		await act(async () => invokeFn(readViewFn()));
		await vi.waitFor(() => {
			if (name === "window mode")
				expect(f.writeWindowMode).toHaveBeenCalledExactlyOnceWith("bordered");
			if (name === "cheat availability")
				expect(f.updatePreferences).toHaveBeenCalledExactlyOnceWith({
					cheats: true,
				});
			if (name === "language")
				expect(f.updatePreferences).toHaveBeenCalledExactlyOnceWith({
					language: "cs",
				});
			if (name === "sound volume")
				expect(f.updatePreferences).toHaveBeenCalledExactlyOnceWith({
					sound: {
						master: 35,
					},
				});
		});
	},
);

it("rejects all preference callbacks in the same stack as Back and throughout its target load", async () => {
	const leaving = Promise.withResolvers<void>();
	const f = await renderSettings(
		[
			"/game/exact.package",
			"/settings/game",
		],
		{
			beforeGameLoadFn: () => leaving.promise,
		},
	);
	const old = readViewFn();
	try {
		await act(async () => {
			buttonByText(f.container, "Back").click();
			for (const change of changes) change.invokeFn(old);
		});
		expect(f.registry.get(SettingsCommandAtom)).toEqual({
			kind: "pending",
			action: "exit",
		});
		await act(async () => {
			for (const change of changes) change.invokeFn(readViewFn());
		});
		expect(f.writeWindowMode).not.toHaveBeenCalled();
		expect(f.updatePreferences).not.toHaveBeenCalled();
	} finally {
		await act(async () => leaving.resolve());
	}
	await vi.waitFor(() =>
		expect(f.router.state.resolvedLocation?.pathname).toBe("/game/exact.package"),
	);
});

it.each([
	"sound",
	"language",
] as const)(
	"settles accepted %s after Settings retirement while refusing later input from that visit",
	async (kind) => {
		const f = await renderSettings([
			"/settings/game",
		]);
		const saving = Promise.withResolvers<void>();
		const writeFn = f.updatePreferences;
		writeFn.mockReturnValueOnce(saving.promise);
		const old = readViewFn();
		try {
			await act(async () => {
				if (kind === "sound") old.model.setSoundVolumeFn("music", 25);
				else old.player.setGameLanguageFn("cs");
			});
			await vi.waitFor(() => expect(writeFn).toHaveBeenCalledOnce());
			await act(async () => {
				await f.router.navigate({
					to: "/main-menu",
				});
				if (kind === "sound") old.model.setSoundVolumeFn("music", 90);
				else old.player.setGameLanguageFn("en");
			});
			expect(writeFn).toHaveBeenCalledOnce();
			await act(async () => saving.resolve());
			await vi.waitFor(() => {
				if (kind === "sound") expect(f.registry.get(SoundSettingsAtom).music).toBe(25);
				else expect(f.registry.get(GameLanguageAtom)).toBe("cs");
			});
			await act(async () => {
				await f.router.navigate({
					to: "/settings/game",
				});
				if (kind === "sound") readViewFn().model.setSoundVolumeFn("music", 45);
				else readViewFn().player.setGameLanguageFn("zh-Hans");
			});
			await vi.waitFor(() => {
				if (kind === "sound") {
					expect(writeFn).toHaveBeenLastCalledWith({
						sound: {
							music: 45,
						},
					});
					expect(f.registry.get(SoundSettingsAtom).music).toBe(45);
				} else {
					expect(writeFn).toHaveBeenLastCalledWith({
						language: "zh-Hans",
					});
					expect(f.registry.get(GameLanguageAtom)).toBe("zh-Hans");
				}
			});
		} finally {
			await act(async () => saving.resolve());
		}
	},
);
