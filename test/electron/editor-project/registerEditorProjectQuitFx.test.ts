import { Deferred, Effect } from "effect";
import { expect, it, vi } from "vitest";
import { app } from "electron";
import { registerEditorProjectQuitFx } from "~electron/main/editor-project/registerEditorProjectQuitFx";
import { ElectronMainRuntime } from "~electron/main/ElectronMainRuntime";

vi.mock("electron", async () => {
	const { EventEmitter } = await import("node:events");
	return {
		app: Object.assign(new EventEmitter(), {
			quit: vi.fn(),
		}),
	};
});

it("blocks repeated quit events until one asynchronous Editor close completes", async () => {
	const started = Effect.runSync(Deferred.make<void>());
	const release = Effect.runSync(Deferred.make<void>());
	const closed = vi.fn();
	await Effect.runPromise(
		registerEditorProjectQuitFx(
			Effect.gen(function* () {
				yield* Deferred.succeed(started, undefined);
				yield* Deferred.await(release);
				yield* Effect.sync(closed);
			}),
		),
	);
	try {
		const first = {
			preventDefault: vi.fn(),
		};
		app.emit("will-quit", first);
		await Effect.runPromise(Deferred.await(started));
		const repeated = {
			preventDefault: vi.fn(),
		};
		app.emit("will-quit", repeated);
		expect(first.preventDefault).toHaveBeenCalledOnce();
		expect(repeated.preventDefault).toHaveBeenCalledOnce();
		expect(app.quit).not.toHaveBeenCalled();
		expect(closed).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(release, undefined));
		await vi.waitFor(() => expect(app.quit).toHaveBeenCalledOnce());
		expect(closed).toHaveBeenCalledOnce();
		const final = {
			preventDefault: vi.fn(),
		};
		app.emit("will-quit", final);
		expect(final.preventDefault).not.toHaveBeenCalled();
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		app.removeAllListeners();
		await ElectronMainRuntime.dispose();
	}
});
