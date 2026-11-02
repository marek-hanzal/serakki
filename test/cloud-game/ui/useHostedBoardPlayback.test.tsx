// @vitest-environment jsdom
import { Effect, Layer } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";
import { useHostedBoardPlayback } from "~/cloud-game/ui/useHostedBoardPlayback";

let selected = createGameEngineFixture();
vi.mock("~/game-presentation/ui/usePackageGameEngine", () => ({
	usePackageGameEngine: () => selected.game,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => Effect.runSync(RendererRuntime.installFx(Layer.empty)));
afterAll(() => RendererRuntime.dispose());

it("pauses the exact departing session without changing a successor's playback reasons", async () => {
	const first = createGameEngineFixture();
	const second = createGameEngineFixture();
	selected = first;
	const root = createRoot(document.createElement("div"));
	const Probe = () => {
		useHostedBoardPlayback();
		return null;
	};
	try {
		await act(async () => root.render(<Probe />));
		expect(first.client.setPauseReasonFn).not.toHaveBeenCalled();
		selected = second;
		await act(async () => root.render(<Probe />));
		await vi.waitFor(() =>
			expect(first.client.setPauseReasonFn).toHaveBeenCalledExactlyOnceWith("route", true),
		);
		expect(second.client.setPauseReasonFn).not.toHaveBeenCalled();
		await act(async () => root.render(null));
		await vi.waitFor(() =>
			expect(second.client.setPauseReasonFn).toHaveBeenCalledExactlyOnceWith("route", true),
		);
		expect(first.client.failStopFn).not.toHaveBeenCalled();
		expect(second.client.failStopFn).not.toHaveBeenCalled();
	} finally {
		await act(async () => root.unmount());
	}
});
