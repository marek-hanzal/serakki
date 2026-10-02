import { Cause, Effect, Exit, Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import { SerapackStorageError } from "~/serapack-catalog/error/SerapackStorageError";
import { createElectronSerapackStorageFx } from "~/serapack-catalog/fx/createElectronSerapackStorageFx";

describe("createElectronSerapackStorageFx", () => {
	it("turns Electron filesystem rejection into one typed transport error", async () => {
		const cause = new Error("disk unavailable");
		const storage = Effect.runSync(
			createElectronSerapackStorageFx(() => ({
				selectImportFileFn: vi.fn().mockResolvedValue("/selected/game.serapack"),
				importFn: vi.fn(),
				installEditorBuildFn: vi.fn(),
				listFn: vi.fn().mockRejectedValue(cause),
				openUserDirectoryFn: vi.fn(),
				readFn: vi.fn(),
				releaseInstallationFn: vi.fn(),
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
			new SerapackStorageError({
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
		const storage = Effect.runSync(createElectronSerapackStorageFx(readApiFn));
		expect(readApiFn).not.toHaveBeenCalled();
		const exit = await Effect.runPromiseExit(storage.listFx);
		if (Exit.isSuccess(exit)) throw new Error("Expected native admission failure.");
		const failure = Cause.findErrorOption(exit.cause);
		if (Option.isNone(failure)) throw new Error("Expected typed transport failure.");
		expect(failure.value).toMatchObject({
			_tag: "SerapackStorageError",
			operation: "list",
			cause,
		});
		expect(readApiFn).toHaveBeenCalledOnce();
	});
});
