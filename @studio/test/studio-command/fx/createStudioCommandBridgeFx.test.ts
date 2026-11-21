import { Effect, Queue } from "effect";
import type { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";
import { afterEach, expect, it, vi } from "vitest";
import { createBackendClientsFx } from "~/client/fx/createBackendClientsFx";
import { createStudioCommandBridgeFx } from "~studio/studio-command/fx/createStudioCommandBridgeFx";
import type { DiagnosticRecordSchema } from "~/diagnostics/schema/DiagnosticRecordSchema";

afterEach(() => vi.useRealTimers());

const fixture = (records: DiagnosticRecordSchema.Type[] = []) => {
	const clients = Effect.runSync(createBackendClientsFx<StudioEventSchema.Type>());
	const bridge = Effect.runSync(
		createStudioCommandBridgeFx({
			clients,
			writeDiagnosticRecordFx: (record) =>
				Effect.sync(() => {
					records.push(record);
				}),
		}),
	);
	const client = clients.connectFn(crypto.randomUUID());
	bridge.setOwnerFn(client, "A");
	return {
		clients,
		bridge,
		client,
	};
};
const result = {
	status: "success",
	steps: [],
	screenshots: [],
	text: "done",
} as const;

it("settles only from the exact client generation and keeps B when A clears late", async () => {
	const { clients, bridge, client } = fixture();
	bridge.setOwnerFn(client, "B");
	const response = Effect.runPromise(bridge.runFx("B", []));
	const event = await Effect.runPromise(Queue.take(client.events));
	if (event.type !== "studio-request") throw new Error("Missing request");
	bridge.clearOwnerFn(client, "A");
	const other = clients.connectFn(crypto.randomUUID());
	bridge.respondFn(other, {
		id: event.request.id,
		result,
	});
	let settled = false;
	void response.then(() => {
		settled = true;
	});
	await Promise.resolve();
	expect(settled).toBe(false);
	bridge.respondFn(client, {
		id: event.request.id,
		result,
	});
	await expect(response).resolves.toEqual(result);
	bridge.closeFn();
	clients.closeFn();
});

it("disconnect returns unknown once, and a late old response cannot settle its successor", async () => {
	const { clients, bridge, client } = fixture();
	const first = Effect.runPromise(bridge.runFx("A", []));
	const oldEvent = await Effect.runPromise(Queue.take(client.events));
	if (oldEvent.type !== "studio-request") throw new Error("Missing request");
	const successor = clients.connectFn(client.id);
	await expect(first).resolves.toMatchObject({
		failure: {
			executionStatus: "unknown",
			code: "owner_changed",
		},
	});
	bridge.setOwnerFn(successor, "A");
	const second = Effect.runPromise(bridge.runFx("A", []));
	const nextEvent = await Effect.runPromise(Queue.take(successor.events));
	if (nextEvent.type !== "studio-request") throw new Error("Missing successor");
	bridge.respondFn(client, {
		id: nextEvent.request.id,
		result,
	});
	bridge.respondFn(successor, {
		id: oldEvent.request.id,
		result,
	});
	bridge.respondFn(successor, {
		id: nextEvent.request.id,
		result,
	});
	await expect(second).resolves.toEqual(result);
	bridge.closeFn();
	clients.closeFn();
});

it("timeout reports requested cancellation and records late confirmation without resettlement", async () => {
	vi.useFakeTimers();
	const records: DiagnosticRecordSchema.Type[] = [];
	const { clients, bridge, client } = fixture(records);
	const response = Effect.runPromise(bridge.runFx("A", []));
	const event = await Effect.runPromise(Queue.take(client.events));
	if (event.type !== "studio-request") throw new Error("Missing request");
	await vi.advanceTimersByTimeAsync(120_000);
	const settled = await response;
	expect(settled).toMatchObject({
		failure: {
			code: "timeout",
			executionStatus: "unknown",
			cancellation: "requested",
		},
	});
	expect(await Effect.runPromise(Queue.take(client.events))).toEqual({
		type: "studio-cancel",
		id: event.request.id,
	});
	bridge.respondFn(client, {
		id: event.request.id,
		result: {
			status: "failed",
			steps: [],
			screenshots: [],
			text: "Cancelled",
			failure: {
				requestId: event.request.id,
				code: "cancelled",
				executionStatus: "unknown",
				cancellation: "confirmed",
				message: "Cancelled",
			},
		},
	});
	await vi.advanceTimersByTimeAsync(1);
	expect(records.filter((record) => record.event === "studio-command-failed")).toHaveLength(1);
	expect(
		records.find((record) => record.event === "studio-command-late-response")?.data,
	).toMatchObject({
		cancellation: "confirmed",
	});
	expect(settled).toMatchObject({
		failure: {
			cancellation: "requested",
		},
	});
	bridge.closeFn();
	clients.closeFn();
});

it("rejects malformed results and mismatched Refresh project identity", async () => {
	const { clients, bridge, client } = fixture();
	const board = Effect.runPromise(bridge.runFx("A", []));
	const event = await Effect.runPromise(Queue.take(client.events));
	if (event.type !== "studio-request") throw new Error("Missing request");
	bridge.respondFn(client, {
		id: event.request.id,
		result: {
			status: "garbage",
		},
	});
	await expect(board).resolves.toMatchObject({
		failure: {
			code: "invalid_response",
			executionStatus: "unknown",
		},
	});
	const refresh = Effect.runPromiseExit(bridge.refreshProjectFx("A"));
	const nextEvent = await Effect.runPromise(Queue.take(client.events));
	if (nextEvent.type !== "studio-request") throw new Error("Missing request");
	bridge.respondFn(client, {
		id: nextEvent.request.id,
		result: {
			status: "refreshed",
			token: "refresh-token",
			projectId: "B",
			revision: 1,
			itemCount: 0,
			resourceCount: 0,
		},
	});
	expect((await refresh)._tag).toBe("Failure");
	bridge.closeFn();
	clients.closeFn();
});

it("keeps admission failure authoritative when the diagnostic observer defects", async () => {
	const clients = Effect.runSync(createBackendClientsFx<StudioEventSchema.Type>());
	const bridge = Effect.runSync(
		createStudioCommandBridgeFx({
			clients,
			writeDiagnosticRecordFx: () => Effect.die("diagnostic failure"),
		}),
	);
	await expect(Effect.runPromise(bridge.runFx("missing", []))).resolves.toMatchObject({
		failure: {
			code: "admission",
			executionStatus: "not_started",
		},
	});
	bridge.closeFn();
	clients.closeFn();
});
