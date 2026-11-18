import { EventEmitter } from "node:events";
import type { WebContents } from "electron";
import { Deferred, Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { registerBackendClientIpcFx } from "~electron/main/registerBackendClientIpcFx";
import { cleanupMcpHarnesses } from "~test/authoring-mcp/http/support/createMcpHarness";
import {
	createSessionHarnessFn,
	unusedSaves,
} from "~test/application-backend/fx/createApplicationApiFx.test/createSessionHarnessFn";

const handlers = vi.hoisted(() => new Map<string, (event: unknown, id: string) => Promise<void>>());
vi.mock("electron", () => ({
	ipcMain: {
		handle: (channel: string, handler: (event: unknown, id: string) => Promise<void>) =>
			handlers.set(channel, handler),
	},
}));

afterEach(async () => {
	handlers.clear();
	await cleanupMcpHarnesses();
});

it("cancels a dead native renderer's queued opening before it can replace the live owner, even while its HTTP signal remains live", async () => {
	const admitted = Effect.runSync(Deferred.make<void>());
	const finish = Effect.runSync(Deferred.make<void>());
	const releaseClientFn = vi.fn(async (_id: string) => {});
	const written = vi.fn();
	const { api, clients } = await createSessionHarnessFn(
		{
			...unusedSaves,
			writeFx: () =>
				Effect.gen(function* () {
					yield* Deferred.succeed(admitted, undefined);
					yield* Deferred.await(finish);
					written();
				}),
		},
		releaseClientFn,
	);
	Effect.runSync(
		registerBackendClientIpcFx({
			clients,
			releaseClientFn,
			trustedRenderer: {
				rendererUrl: "http://localhost",
				isTrustedUrlFn: () => true,
				isTrustedIpcSenderFn: () => true,
				assertTrustedIpcSenderFx: () => Effect.void,
				registerWindowFx: () => Effect.void,
			},
		}),
	);
	const bindFn = handlers.get(SerakkiElectronApi.channels.backendClientBind);
	if (bindFn === undefined) throw new Error("Missing native binding");
	const idA = crypto.randomUUID();
	const idB = crypto.randomUUID();
	await api.request("/api/client/open", {
		method: "POST",
		headers: {
			"x-serakki-client": idA,
		},
	});
	const sender = new EventEmitter();
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: This native boundary uses only EventEmitter methods on WebContents.
	const nativeSender = sender as unknown as WebContents;
	await bindFn(
		{
			sender: nativeSender,
		},
		idB,
	);
	const opening = vi.spyOn(clients, "openFx");
	const controller = new AbortController();
	try {
		const save = api.request(
			`/api/saves/write?packageId=${encodeURIComponent(JSON.stringify("game"))}`,
			{
				method: "POST",
				headers: {
					"x-serakki-client": idA,
				},
				body: "accepted save",
			},
		);
		await Effect.runPromise(Deferred.await(admitted));
		const pending = api.request("/api/client/open", {
			method: "POST",
			headers: {
				"x-serakki-client": idB,
			},
			signal: controller.signal,
		});
		await vi.waitFor(() => expect(opening).toHaveBeenCalledOnce());
		sender.emit("destroyed");
		expect(controller.signal.aborted).toBe(false);
		expect(clients.isActiveFn(idA)).toBe(true);
		expect(releaseClientFn).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(finish, undefined));
		expect((await save).status).toBe(200);
		expect((await pending).status).toBe(499);
		await vi.waitFor(() => expect(releaseClientFn).toHaveBeenCalledOnce());
		expect(releaseClientFn).toHaveBeenCalledExactlyOnceWith(idB);
		expect(written).toHaveBeenCalledOnce();
		expect(clients.isActiveFn(idA)).toBe(true);
		expect(clients.isActiveFn(idB)).toBe(false);
		expect(
			await Effect.runPromise(clients.withActiveIdFx(idA, Effect.succeed("live"))),
		).toEqual({
			type: "accepted",
			value: "live",
		});
	} finally {
		Effect.runSync(Deferred.succeed(finish, undefined));
		clients.closeFn();
	}
});
