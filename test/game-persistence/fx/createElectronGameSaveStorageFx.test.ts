import { Cause, Effect, Exit, Option } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createElectronGameSaveStorageFx } from "~/game-persistence/fx/createElectronGameSaveStorageFx";

describe("createElectronGameSaveStorageFx", () => {
	it("turns Electron filesystem rejection into one typed transport error", async () => {
		const cause = new Error("disk full");
		const storage = Effect.runSync(
			createElectronGameSaveStorageFx(() => ({
				clearFn: vi.fn(),
				listFn: vi.fn(),
				restoreFn: vi.fn(),
				readFn: vi.fn(),
				writeFn: vi.fn().mockRejectedValue(cause),
			})),
		);
		const exit = await Effect.runPromiseExit(
			storage.writeFx(
				{
					packageId: "serakki",
				},
				new Uint8Array([
					1,
				]),
			),
		);
		expect(Exit.isFailure(exit)).toBe(true);
		if (Exit.isSuccess(exit)) throw new Error("Expected storage failure.");
		const failure = Cause.findErrorOption(exit.cause);
		expect(Option.isSome(failure)).toBe(true);
		if (Option.isNone(failure)) throw new Error("Expected typed storage failure.");
		expect(failure.value).toMatchObject({
			_tag: "GameSaveStorageError",
			operation: "write",
			cause,
		});
	});
	it("defers a missing preload bridge until request and maps its getter failure", async () => {
		const cause = new Error("preload not mounted");
		const readApiFn = vi.fn(() => {
			throw cause;
		});
		const storage = Effect.runSync(createElectronGameSaveStorageFx(readApiFn));
		expect(readApiFn).not.toHaveBeenCalled();
		const exit = await Effect.runPromiseExit(
			storage.listFx({
				packageId: "test",
			}),
		);
		if (Exit.isSuccess(exit)) throw new Error("Expected native admission failure.");
		const failure = Cause.findErrorOption(exit.cause);
		if (Option.isNone(failure)) throw new Error("Expected typed transport failure.");
		expect(failure.value).toMatchObject({
			_tag: "GameSaveStorageError",
			operation: "list",
			cause,
		});
		expect(readApiFn).toHaveBeenCalledOnce();
	});
});
