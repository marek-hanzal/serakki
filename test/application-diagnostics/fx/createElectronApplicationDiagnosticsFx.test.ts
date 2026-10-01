import { Cause, Effect, Exit, Option } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createElectronApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createElectronApplicationDiagnosticsFx";
import type { DiagnosticRecord } from "~electron/contract/diagnostics/DiagnosticRecord";
import type { ApplicationLogRecordSchema } from "~electron/contract/diagnostics/ApplicationLogRecord";

const record: DiagnosticRecord = {
	level: "fatal",
	category: [
		"game",
	],
	event: "failed",
};
const applicationRecord: ApplicationLogRecordSchema.Type = {
	level: "fatal",
	message: "Original failure",
	body: "Keep this error",
};
afterEach(() => vi.restoreAllMocks());

it("does not join pending log writes and warns once per channel without replacing product failure", async () => {
	let rejectWriteFn: (cause: unknown) => void = () => {
		throw new Error("Missing pending writer");
	};
	const pendingWrite = new Promise<void>((_resolve, reject) => {
		rejectWriteFn = reject;
	});
	const api: Window["serakki"]["diagnostics"] = {
		writeFn: vi.fn(() => pendingWrite),
		writeApplicationFn: vi.fn(() => pendingWrite),
		openDirectoryFn: () => Promise.resolve(),
		exportFn: () => Promise.resolve(false),
	};
	const readApiFn = vi.fn(() => api);
	const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
	const diagnostics = Effect.runSync(createElectronApplicationDiagnosticsFx(readApiFn));
	expect(readApiFn).not.toHaveBeenCalled();
	Effect.runSync(diagnostics.writeDiagnosticRecordFx(record));
	Effect.runSync(diagnostics.writeApplicationLogFx(applicationRecord));
	expect(api.writeFn).toHaveBeenCalledWith(record);
	expect(api.writeApplicationFn).toHaveBeenCalledWith(applicationRecord);
	const failure = new Error("disk refused diagnostics");
	rejectWriteFn(failure);
	await Promise.resolve();
	expect(warning.mock.calls).toEqual([
		[
			"Serakki diagnostics are unavailable.",
			failure,
		],
		[
			"Serakki application diagnostics are unavailable.",
			failure,
		],
	]);
	Effect.runSync(diagnostics.writeDiagnosticRecordFx(record));
	Effect.runSync(diagnostics.writeApplicationLogFx(applicationRecord));
	await Promise.resolve();
	expect(warning).toHaveBeenCalledTimes(2);
});

it("defers absent preload admission and keeps explicit directory/export requests fallible", async () => {
	const cause = new Error("preload unavailable");
	const readApiFn = vi.fn(() => {
		throw cause;
	});
	const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
	const diagnostics = Effect.runSync(createElectronApplicationDiagnosticsFx(readApiFn));
	expect(readApiFn).not.toHaveBeenCalled();
	Effect.runSync(diagnostics.writeDiagnosticRecordFx(record));
	Effect.runSync(diagnostics.writeDiagnosticRecordFx(record));
	expect(warning).toHaveBeenCalledOnce();
	for (const requestFx of [
		diagnostics.openDirectoryFx,
		diagnostics.exportFx,
	]) {
		const exit = await Effect.runPromiseExit(requestFx);
		if (Exit.isSuccess(exit)) throw new Error("Expected failed native request");
		const failure = Cause.findErrorOption(exit.cause);
		if (Option.isNone(failure)) throw new Error("Expected request error");
		expect(failure.value).toBe(cause);
	}
});
