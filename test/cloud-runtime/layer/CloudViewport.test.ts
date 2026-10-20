// @vitest-environment jsdom
import { Context, Effect, Layer } from "effect";
import { expect, it, vi } from "vitest";
import { CloudRendererLayer } from "~/cloud-runtime/layer/CloudRendererLayer";
import { TickClockFx } from "~/game-tick/context/TickClockFx";

it("injects the viewport clock into the shared cloud host without requesting account data", async () => {
	let now = 0;
	vi.spyOn(performance, "now").mockImplementation(() => now);
	vi.stubGlobal("innerWidth", 1280);
	const fetchFn = vi.fn<typeof fetch>(async () => {
		throw new Error("Unexpected application request");
	});
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const context = yield* Layer.build(
					CloudRendererLayer("/api", "viewport-player", fetchFn),
				);
				const clock = Context.get(context, TickClockFx);
				now = 100;
				vi.stubGlobal("innerWidth", 900);
				window.dispatchEvent(new Event("resize"));
				now = 5000;
				expect(yield* clock).toBe(100);
				vi.stubGlobal("innerWidth", 1280);
				window.dispatchEvent(new Event("resize"));
				now = 5100;
				expect(yield* clock).toBe(200);
				expect(fetchFn).not.toHaveBeenCalled();
			}),
		),
	);
});
