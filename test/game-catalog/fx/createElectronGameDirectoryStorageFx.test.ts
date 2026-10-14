import { Cause, Effect, Exit, Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import { GameDirectoryStorageError } from "~/game-catalog/error/GameDirectoryStorageError";
import { createElectronGameDirectoryStorageFx } from "~/game-catalog/fx/createElectronGameDirectoryStorageFx";

describe("createElectronGameDirectoryStorageFx", () => {
	it("turns Electron filesystem rejection into one typed transport error", async () => {
		const cause = new Error("disk unavailable");
		const storage = Effect.runSync(
			createElectronGameDirectoryStorageFx(() => ({
				selectImportFileFn: vi.fn().mockResolvedValue("/selected/game"),
				importFn: vi.fn(),
				installEditorBuildFn: vi.fn(),
				listFn: vi.fn().mockRejectedValue(cause),
				readFn: vi.fn(),
				releaseResourcesFn: vi.fn(),
				removeFn: vi.fn(),
			})),
		);
		const exit = await Effect.runPromiseExit(storage.listFx);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isSuccess(exit)) throw new Error("Expected storage failure.");
		const failure = Cause.findErrorOption(exit.cause);
		expect(Option.isSome(failure)).toBe(true);
		if (Option.isNone(failure)) throw new Error("Expected typed storage failure.");
		expect(failure.value).toEqual(
			new GameDirectoryStorageError({
				operation: "list",
				cause,
			}),
		);
	});
	it("defers a missing preload bridge until request and maps its getter failure", async () => {
		const cause = new Error("preload not mounted");
		const readApiFn = vi.fn(() => {
			throw cause;
		});
		const storage = Effect.runSync(createElectronGameDirectoryStorageFx(readApiFn));
		expect(readApiFn).not.toHaveBeenCalled();
		const exit = await Effect.runPromiseExit(storage.listFx);
		if (Exit.isSuccess(exit)) throw new Error("Expected native admission failure.");
		const failure = Cause.findErrorOption(exit.cause);
		if (Option.isNone(failure)) throw new Error("Expected typed transport failure.");
		expect(failure.value).toMatchObject({
			_tag: "GameDirectoryStorageError",
			operation: "list",
			cause,
		});
		expect(readApiFn).toHaveBeenCalledOnce();
	});
});
