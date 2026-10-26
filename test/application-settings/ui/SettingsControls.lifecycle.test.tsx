// @vitest-environment jsdom
import { Effect, Layer } from "effect";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { act, type ComponentProps } from "react";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import type { useSettingsModel } from "~/application-settings/ui/useSettingsModel";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { buttonByText, renderSettings } from "./Settings.test/fixture";

const writeLanguageFn = vi.fn<(language: GameLanguageSchema.Type) => Promise<void>>(() =>
	Promise.resolve(),
);

let latest: useSettingsModel.Output | undefined;
vi.mock("~/application-settings/ui/ModelProvider", async (importOriginalFn) => {
	const original =
		await importOriginalFn<typeof import("~/application-settings/ui/ModelProvider")>();
	return {
		...original,
		ModelProvider: (props: ComponentProps<typeof original.ModelProvider>) => {
			latest = props.model;
			return <original.ModelProvider {...props} />;
		},
	};
});
const readModelFn = () => {
	if (latest === undefined) throw new Error("Expected Settings model.");
	return latest;
};
const changes = [
	{
		name: "window mode",
		invokeFn: (model: useSettingsModel.Output) => {
			if (model.selectWindowModeFn === undefined)
				throw new Error("Expected window capability.");
			model.selectWindowModeFn("bordered");
		},
	},
	{
		name: "cheat availability",
		invokeFn: (model: useSettingsModel.Output) => model.setCheatToolsAvailableFn(true),
	},
	{
		name: "language",
		invokeFn: (model: useSettingsModel.Output) => model.setGameLanguageFn("cs"),
	},
	{
		name: "sound volume",
		invokeFn: (model: useSettingsModel.Output) => model.setSoundVolumeFn("master", 35),
	},
] as const;

beforeAll(() => {
	Effect.runSync(
		RendererRuntime.installFx(
			Layer.mergeAll(
				TestRendererLayer,
				Layer.succeed(GameLanguagePreferences, {
					readFx: Effect.succeed("en" as const),
					writeFx: (language) => Effect.tryPromise(() => writeLanguageFn(language)),
				}),
			),
		),
	);
	RendererRuntime.runSync(Effect.void);
});
beforeEach(() => {
	latest = undefined;
	writeLanguageFn.mockReset().mockResolvedValue(undefined);
});
afterAll(() => RendererRuntime.dispose());

it.each(changes.slice(1))(
	"retires $name callbacks on Settings leave and rejects them after reentry",
	async ({ name, invokeFn }) => {
		const f = await renderSettings([
			"/desktop/settings/sound",
		]);
		const old = readModelFn();
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/main-menu",
			});
			invokeFn(old);
		});
		await act(async () => {
			await f.router.navigate({
				to: "/desktop/settings/common",
			});
			invokeFn(old);
		});
		expect(f.writeWindowMode).not.toHaveBeenCalled();
		expect(f.writeCheatAvailability).not.toHaveBeenCalled();
		expect(f.writeSound).not.toHaveBeenCalled();
		expect(writeLanguageFn).not.toHaveBeenCalled();
		await act(async () => invokeFn(readModelFn()));
		await vi.waitFor(() => {
			if (name === "window mode")
				expect(f.writeWindowMode).toHaveBeenCalledExactlyOnceWith("bordered");
			if (name === "cheat availability")
				expect(f.writeCheatAvailability).toHaveBeenCalledExactlyOnceWith(true);
			if (name === "language") expect(writeLanguageFn).toHaveBeenCalledExactlyOnceWith("cs");
			if (name === "sound volume")
				expect(f.writeSound).toHaveBeenCalledExactlyOnceWith("master", 35);
		});
	},
);

it("rejects all preference callbacks in the same stack as Back and throughout its target load", async () => {
	const leaving = Promise.withResolvers<void>();
	const f = await renderSettings(
		[
			"/desktop/game/exact.package",
			"/desktop/settings/sound",
		],
		{
			beforeGameLoadFn: () => leaving.promise,
		},
	);
	const old = readModelFn();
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
			for (const change of changes) change.invokeFn(readModelFn());
		});
		expect(f.writeWindowMode).not.toHaveBeenCalled();
		expect(f.writeCheatAvailability).not.toHaveBeenCalled();
		expect(f.writeSound).not.toHaveBeenCalled();
		expect(writeLanguageFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => leaving.resolve());
	}
	await vi.waitFor(() =>
		expect(f.router.state.resolvedLocation?.pathname).toBe("/desktop/game/exact.package"),
	);
});

it.each([
	"sound",
	"language",
] as const)(
	"settles accepted %s after Settings retirement while refusing later input from that visit",
	async (kind) => {
		const f = await renderSettings([
			"/desktop/settings/sound",
		]);
		const saving = Promise.withResolvers<void>();
		const writeFn = kind === "sound" ? f.writeSound : writeLanguageFn;
		writeFn.mockReturnValueOnce(saving.promise);
		const old = readModelFn();
		try {
			await act(async () => {
				if (kind === "sound") old.setSoundVolumeFn("music", 25);
				else old.setGameLanguageFn("cs");
			});
			await vi.waitFor(() => expect(writeFn).toHaveBeenCalledOnce());
			await act(async () => {
				await f.router.navigate({
					to: "/desktop/main-menu",
				});
				if (kind === "sound") old.setSoundVolumeFn("music", 90);
				else old.setGameLanguageFn("en");
			});
			expect(writeFn).toHaveBeenCalledOnce();
			await act(async () => saving.resolve());
			await vi.waitFor(() => {
				if (kind === "sound") expect(f.registry.get(SoundSettingsAtom).music).toBe(25);
				else expect(f.registry.get(GameLanguageAtom)).toBe("cs");
			});
			await act(async () => {
				await f.router.navigate({
					to: "/desktop/settings/sound",
				});
				if (kind === "sound") readModelFn().setSoundVolumeFn("music", 45);
				else readModelFn().setGameLanguageFn("zh-Hans");
			});
			await vi.waitFor(() => {
				if (kind === "sound") {
					expect(writeFn).toHaveBeenLastCalledWith("music", 45);
					expect(f.registry.get(SoundSettingsAtom).music).toBe(45);
				} else {
					expect(writeFn).toHaveBeenLastCalledWith("zh-Hans");
					expect(f.registry.get(GameLanguageAtom)).toBe("zh-Hans");
				}
			});
		} finally {
			await act(async () => saving.resolve());
		}
	},
);
