// long-file: 271 lines; registerBackendClientIpcFx native-lifetime scenarios on one session harness: client rebinding across death and stale callbacks, and admission revoked on each renderer termination.
import { EventEmitter } from "node:events";
import type { WebContents } from "electron";
import { Deferred, Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { TrustedRenderer } from "~electron/main/security/TrustedRenderer";
import { createBackendClientsFx } from "~/application-backend/fx/createBackendClientsFx";

const handlers = vi.hoisted(() => new Map<string, (event: unknown, id: string) => Promise<void>>());
vi.mock("electron", () => ({
	ipcMain: {
		handle: (channel: string, handler: (event: unknown, id: string) => Promise<void>) =>
			handlers.set(channel, handler),
	},
}));
import { registerBackendClientIpcFx } from "~electron/main/registerBackendClientIpcFx";

import {
	createSessionHarnessFn,
	createDelayedBodyFn,
	unusedSaves,
} from "~test/application-backend/fx/createApplicationApiFx.test/createSessionHarnessFn";

afterEach(async () => {
	handlers.clear();
});

const trustedRenderer: TrustedRenderer = {
	rendererUrl: "http://127.0.0.1:1234",
	isTrustedUrlFn: () => true,
	isTrustedIpcSenderFn: () => true,
	assertTrustedIpcSenderFx: () => Effect.void,
	registerWindowFx: () => Effect.void,
};

it("rebinds native client lifetimes without letting death or stale callbacks release a successor or another renderer", async () => {
	const clients = Effect.runSync(createBackendClientsFx());
	const releaseClientFn = vi.fn(async () => {});

	Effect.runSync(
		registerBackendClientIpcFx({
			clients,
			releaseClientFn,
			trustedRenderer,
		}),
	);
	const bindFn = handlers.get(SerakkiElectronApi.channels.backendClientBind);
	if (bindFn === undefined) throw new Error("Missing native backend binding");
	const sender = new EventEmitter();
	const otherSender = new EventEmitter();
	// Native WebContents cannot be constructed headlessly; the owner only subscribes to these events.
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: The fixture supplies exactly the EventEmitter capability used by this native boundary.
	const nativeSender = sender as unknown as WebContents;
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: The second synthetic renderer exercises independent native ownership.
	const otherNativeSender = otherSender as unknown as WebContents;
	const idA = "11111111-1111-4111-8111-111111111111";
	const idB = "22222222-2222-4222-8222-222222222222";
	const otherId = "33333333-3333-4333-8333-333333333333";
	const other = clients.connectFn(otherId);
	await bindFn(
		{
			sender: otherNativeSender,
		},
		otherId,
	);
	clients.connectFn(idA);
	await bindFn(
		{
			sender: nativeSender,
		},
		idA,
	);
	const oldReleaseAFn = sender.listeners("destroyed")[0];
	const oldNavigationAFn = sender.listeners("did-start-navigation")[0];
	if (oldReleaseAFn === undefined || oldNavigationAFn === undefined)
		throw new Error("Missing A listeners");
	clients.connectFn(idB);
	await bindFn(
		{
			sender: nativeSender,
		},
		idB,
	);
	expect(releaseClientFn.mock.calls).toEqual([
		[
			idA,
		],
	]);
	expect(clients.readFn(idA)).toBeUndefined();
	expect(sender.listeners("destroyed")).not.toContain(oldReleaseAFn);
	expect(sender.listeners("did-start-navigation")).not.toContain(oldNavigationAFn);
	const oldReleaseBFn = sender.listeners("render-process-gone")[0];
	if (oldReleaseBFn === undefined) throw new Error("Missing B listener");
	expect(sender.listenerCount("destroyed")).toBe(1);
	expect(sender.listenerCount("render-process-gone")).toBe(1);
	expect(sender.listenerCount("did-start-navigation")).toBe(1);
	sender.emit("did-start-navigation", {}, "http://127.0.0.1:1234/studio", true, true);
	sender.emit("did-start-navigation", {}, "http://127.0.0.1:1234/frame", false, false);
	expect(releaseClientFn).toHaveBeenCalledOnce();
	const successorA = clients.connectFn(idA);
	await bindFn(
		{
			sender: nativeSender,
		},
		idA,
	);
	oldReleaseAFn();
	oldNavigationAFn({}, "http://127.0.0.1:1234/old", false, true);
	oldReleaseBFn();
	expect(clients.readFn(idA)).toBe(successorA);
	expect(clients.readFn(otherId)).toBe(other);
	expect(releaseClientFn.mock.calls).toEqual([
		[
			idA,
		],
		[
			idB,
		],
	]);
	sender.emit("render-process-gone");
	sender.emit("destroyed");
	oldReleaseAFn();
	oldReleaseBFn();
	expect(clients.readFn(idA)).toBeUndefined();
	expect(clients.readFn(otherId)).toBe(other);
	expect(releaseClientFn.mock.calls).toEqual([
		[
			idA,
		],
		[
			idB,
		],
		[
			idA,
		],
	]);
	expect(sender.eventNames()).toEqual([]);
	otherSender.emit("destroyed");
	expect(clients.readFn(otherId)).toBeUndefined();
	await vi.waitFor(() => expect(releaseClientFn).toHaveBeenCalledTimes(4));
	expect(releaseClientFn.mock.calls).toEqual([
		[
			idA,
		],
		[
			idB,
		],
		[
			idA,
		],
		[
			otherId,
		],
	]);
	expect(otherSender.eventNames()).toEqual([]);
	clients.closeFn();
});

it.each([
	"render-process-gone",
	"destroyed",
	"navigation",
])(
	"revokes finite HTTP admission on native %s while an accepted save settles",
	async (termination) => {
		const entered = Effect.runSync(Deferred.make<void>());
		const finish = Effect.runSync(Deferred.make<void>());
		const events: string[] = [];
		const written: string[] = [];
		const releaseClientFn = vi.fn(async () => {
			events.push("released");
		});
		const { api, clients } = await createSessionHarnessFn(
			{
				...unusedSaves,
				writeFx: (_key, bytes) =>
					Effect.gen(function* () {
						events.push("admitted");
						yield* Deferred.succeed(entered, undefined);
						yield* Deferred.await(finish);
						written.push(new TextDecoder().decode(bytes));
						events.push("committed");
					}),
			},
			releaseClientFn,
		);
		Effect.runSync(
			registerBackendClientIpcFx({
				clients,
				releaseClientFn,
				trustedRenderer,
			}),
		);
		const bindFn = handlers.get(SerakkiElectronApi.channels.backendClientBind);
		if (bindFn === undefined) throw new Error("Missing native binding");
		const sender = new EventEmitter();
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: This boundary uses only EventEmitter methods on native WebContents.
		const nativeSender = sender as unknown as WebContents;
		const id = crypto.randomUUID();
		const headers = {
			"x-serakki-client": id,
		};
		await bindFn(
			{
				sender: nativeSender,
			},
			id,
		);
		await api.request("/api/client/open", {
			method: "POST",
			headers,
		});
		const admit = vi.spyOn(clients, "withActiveIdFx");
		const path = `http://localhost/api/saves/write?packageId=${encodeURIComponent(JSON.stringify("game"))}`;
		const delayed = createDelayedBodyFn("late body");
		try {
			const accepted = api.request(path, {
				method: "POST",
				headers,
				body: "accepted",
			});
			await Effect.runPromise(Deferred.await(entered));
			const queued = api.request(path, {
				method: "POST",
				headers,
				body: "queued",
			});
			await vi.waitFor(() => expect(admit).toHaveBeenCalledTimes(2));
			const init = {
				method: "POST",
				headers,
				body: delayed.body,
				duplex: "half",
			};
			const late = api.fetch(new Request(path, init));
			await delayed.reading;
			if (termination === "navigation")
				sender.emit("did-start-navigation", {}, "http://localhost/next", false, true);
			else sender.emit(termination);
			expect(clients.isActiveFn(id)).toBe(false);
			expect(releaseClientFn).not.toHaveBeenCalled();
			delayed.releaseFn();
			Effect.runSync(Deferred.succeed(finish, undefined));
			expect((await accepted).status).toBe(200);
			expect((await queued).status).toBe(410);
			expect((await late).status).toBe(410);
			await vi.waitFor(() => expect(releaseClientFn).toHaveBeenCalledOnce());
			expect(written).toEqual([
				"accepted",
			]);
			expect(events).toEqual([
				"admitted",
				"committed",
				"released",
			]);
			const successor = crypto.randomUUID();
			await api.request("/api/client/open", {
				method: "POST",
				headers: {
					"x-serakki-client": successor,
				},
			});
			sender.emit("destroyed");
			expect(clients.isActiveFn(successor)).toBe(true);
		} finally {
			Effect.runSync(Deferred.succeed(finish, undefined));
			clients.closeFn();
		}
	},
);
