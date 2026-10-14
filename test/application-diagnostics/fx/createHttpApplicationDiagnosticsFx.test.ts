import type { DiagnosticRecord } from "~/application-diagnostics/schema/DiagnosticRecord";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createHttpApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createHttpApplicationDiagnosticsFx";

const record: DiagnosticRecord = {
	level: "fatal",
	category: [
		"game",
	],
	event: "failed",
};
const applicationRecord = {
	level: "fatal",
	message: "Original failure",
	body: "Keep this error",
} as const;
afterEach(() => vi.restoreAllMocks());

it("does not join pending HTTP log writes and warns once per channel without replacing product failure", async () => {
	let rejectFn = (_cause: unknown) => {};
	const pending = new Promise<Response>((_resolve, reject) => {
		rejectFn = reject;
	});
	const fetchFn = vi.fn(() => pending);
	const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
	const diagnostics = Effect.runSync(
		createHttpApplicationDiagnosticsFx({
			baseUrl: "https://data.serakki.test/api",
			clientId: "browser",
			readyFx: Effect.void,
			subscribeFn: () => () => {},
			fetchFn,
		}),
	);
	expect(fetchFn).not.toHaveBeenCalled();
	Effect.runSync(diagnostics.writeDiagnosticRecordFx(record));
	Effect.runSync(diagnostics.writeApplicationLogFx(applicationRecord));
	expect(fetchFn).toHaveBeenCalledTimes(2);
	const failure = new Error("Remote diagnostics unavailable");
	rejectFn(failure);
	await vi.waitFor(() => expect(warning).toHaveBeenCalledTimes(2));
	expect(warning).toHaveBeenCalledWith("Serakki diagnostics are unavailable.", failure);
	expect(warning).toHaveBeenCalledWith(
		"Serakki application diagnostics are unavailable.",
		failure,
	);
	Effect.runSync(diagnostics.writeDiagnosticRecordFx(record));
	Effect.runSync(diagnostics.writeApplicationLogFx(applicationRecord));
	await new Promise<void>((resolve) => setImmediate(resolve));
	expect(warning).toHaveBeenCalledTimes(2);
});
