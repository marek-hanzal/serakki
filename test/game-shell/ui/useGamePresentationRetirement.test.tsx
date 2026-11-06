// @vitest-environment jsdom
import { Deferred, Effect, Fiber } from "effect";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { createGamePresentationFx } from "~/playable-game/fx/createGamePresentationFx";
import { useGamePresentationRetirement } from "~/game-shell/ui/useGamePresentationRetirement";
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		runSync: Effect.runSync,
	},
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("shows the captured Board while its destroyed scene still waits for texture release", async () => {
	const presentation = Effect.runSync(createGamePresentationFx());
	const unload = Deferred.makeUnsafe<void>();
	const closing = Deferred.makeUnsafe<void>();
	const host = document.createElement("div");
	const root = createRoot(host);
	const drawImage = vi.fn();
	Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
		configurable: true,
		value: () => ({
			drawImage,
		}),
	});
	vi.spyOn(document, "hidden", "get").mockReturnValue(false);
	Effect.runSync(
		presentation.registerFx(
			Effect.gen(function* () {
				host.querySelector("[data-source]")?.remove();
				yield* Deferred.succeed(closing, undefined);
				yield* Deferred.await(unload);
			}),
		),
	);
	const Probe = () => {
		const owner = useGamePresentationRetirement({
			presentation,
		});
		return (
			<div ref={owner.sourceRef}>
				<div
					style={{
						opacity: 0,
					}}
				>
					<canvas
						data-source="true"
						style={{
							opacity: 0.6,
						}}
					/>
				</div>
				<div
					ref={owner.stillRef}
					data-still="true"
					hidden={!owner.showStill}
				/>
			</div>
		);
	};
	try {
		await act(async () => root.render(<Probe />));
		let retirement: Fiber.Fiber<void> | undefined;
		await act(async () => {
			retirement = Effect.runFork(presentation.retireFx);
		});
		await Effect.runPromise(Deferred.await(closing));
		expect(presentation.isRetirementCompleteFn()).toBe(false);
		expect(host.querySelector("[data-source]")).toBeNull();
		expect(drawImage).toHaveBeenCalledOnce();
		expect(host.querySelector("[data-still]")?.hasAttribute("hidden")).toBe(false);
		expect(host.querySelector("[data-still] canvas")).not.toBeNull();
		expect(host.querySelector("[data-still] canvas")).toHaveProperty("style.opacity", "0");
		await act(async () => {
			Effect.runSync(Deferred.succeed(unload, undefined));
			if (retirement !== undefined) await Effect.runPromise(Fiber.join(retirement));
		});
	} finally {
		Effect.runSync(Deferred.succeed(unload, undefined));
		await act(async () => root.unmount());
		vi.restoreAllMocks();
	}
});
