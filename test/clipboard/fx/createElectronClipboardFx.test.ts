import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { createElectronClipboardFx } from "~/clipboard/fx/createElectronClipboardFx";

describe("injected native clipboard", () => {
	it("admits preload late and retains its exact native host despite another caller Context", async () => {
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
		const otherWriteTextFn = vi.fn(() => Promise.resolve());
		const otherHost = Effect.runSync(
			createElectronClipboardFx(() => ({
				writeTextFn: otherWriteTextFn,
			})),
		);
		await Effect.runPromise(
			clipboard.writeTextFx("host A").pipe(Effect.provideService(Clipboard, otherHost)),
		);
		expect(writeTextFn).toHaveBeenCalledExactlyOnceWith("host A");
		expect(otherWriteTextFn).not.toHaveBeenCalled();
	});
});
