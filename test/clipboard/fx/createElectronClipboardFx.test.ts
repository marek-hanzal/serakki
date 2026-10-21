import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { createElectronClipboardFx } from "~/clipboard/fx/createElectronClipboardFx";

describe("injected native clipboard", () => {
	it("admits preload late after a rejected native clipboard write", async () => {
		let attached = false;
		const unavailable = new Error("Preload not attached");
		const writeTextFn = vi.fn(() => Promise.resolve());
		const getApiFn = vi.fn((): SerakkiElectronApi.Api["clipboard"] => {
			if (!attached) throw unavailable;
			return {
				writeTextFn,
			};
		});
		const clipboard = Effect.runSync(createElectronClipboardFx(getApiFn));
		expect(getApiFn).not.toHaveBeenCalled();
		await expect(Effect.runPromise(clipboard.writeTextFx("before preload"))).rejects.toBe(
			unavailable,
		);
		attached = true;
		await Effect.runPromise(clipboard.writeTextFx("host A"));
		expect(writeTextFn).toHaveBeenCalledExactlyOnceWith("host A");
	});
});
