import { createDataApiTestFn } from "~test/application-backend/serverfn/createDataApiTestFn";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
const first = {
	type: "diagnostic" as const,
	record: {
		level: "info" as const,
		category: [
			"game",
		],
		event: "first",
		sessionId: `exact:${"s".repeat(120)}:\u0000\ud800`,
	},
};
const second = {
	type: "application" as const,
	record: {
		level: "warning" as const,
		message: "Second",
		body: "Ordered",
	},
};
const requestFn = (
	app: {
		readonly request: (path: string, init?: RequestInit) => Promise<Response>;
	},
	records: unknown[],
) =>
	app.request("/api/diagnostics/batch", {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
		},
		body: JSON.stringify({
			records,
		}),
	});
it("settles ordered tagged records sequentially through the original diagnostic owners", async () => {
	const events: string[] = [];
	const sessionIds: (string | undefined)[] = [];
	let releaseFn: (() => void) | undefined;
	const pending = new Promise<void>((resolve) => {
		releaseFn = resolve;
	});
	const diagnostics: Pick<DiagnosticLog, "writeFx" | "writeApplicationFx"> = {
		writeFx: (record) =>
			Effect.promise(async () => {
				sessionIds.push(record.sessionId);
				events.push(record.event);
				await pending;
				events.push("first settled");
			}),
		writeApplicationFx: (record) =>
			Effect.sync(() => {
				events.push(record.message);
			}),
	};
	const app = createDataApiTestFn({
		diagnostics: diagnostics,
	});
	const sending = requestFn(app, [
		first,
		second,
	]);
	await vi.waitFor(() =>
		expect(events).toEqual([
			"first",
		]),
	);
	releaseFn?.();
	expect((await sending).status).toBe(200);
	expect(events).toEqual([
		"first",
		"first settled",
		"Second",
	]);
	expect(sessionIds).toEqual([
		first.record.sessionId,
	]);
});
it("rejects an invalid batch before any earlier valid record can be persisted", async () => {
	const diagnostics: Pick<DiagnosticLog, "writeFx" | "writeApplicationFx"> = {
		writeFx: vi.fn(() => Effect.void),
		writeApplicationFx: vi.fn(() => Effect.void),
	};
	const app = createDataApiTestFn({
		diagnostics: diagnostics,
	});
	const response = await requestFn(app, [
		first,
		{
			...second,
			record: {
				...second.record,
				level: "invalid",
			},
		},
	]);
	expect(response.status).toBe(400);
	expect(diagnostics.writeFx).not.toHaveBeenCalled();
	expect(diagnostics.writeApplicationFx).not.toHaveBeenCalled();
});
