// @vitest-environment jsdom
import { Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { LauncherStartupAtom } from "~/launcher/atom/LauncherStartupAtom";
import { WindowModeReadyAtom } from "~/window-mode/atom/WindowModeReadyAtom";
import {
	LauncherStartupHostLayer,
	prepareDefaultStartupFn,
} from "./LauncherStartupAtom.test/fixture";

vi.mock("~/launcher/fx/prepareLauncherHeroFx", () => ({
	prepareLauncherHeroFx: ({ fallbackUrl }: { fallbackUrl: string }) =>
		Effect.succeed({
			url: fallbackUrl,
		}),
}));

beforeAll(() => Effect.runSync(RendererRuntime.installFx(LauncherStartupHostLayer)));
afterAll(() => RendererRuntime.dispose());

it("admits browser startup without reading or inventing a native window preference", async () => {
	const { registry } = prepareDefaultStartupFn(false);
	registry.mount(LauncherStartupAtom);
	await vi.waitFor(() => {
		const startup = registry.get(LauncherStartupAtom);
		expect(AsyncResult.isSuccess(startup) && !startup.waiting).toBe(true);
		if (AsyncResult.isSuccess(startup)) expect(startup.value.windowMode).toBeUndefined();
	});
	expect(registry.get(WindowModeReadyAtom)).toBe(false);
});
