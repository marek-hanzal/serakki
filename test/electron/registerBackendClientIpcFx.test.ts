import { EventEmitter } from "node:events";
import type { WebContents } from "electron";
import { Effect } from "effect";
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

afterEach(() => handlers.clear());

it("rebinds native client lifetimes without letting death or stale callbacks release a successor or another renderer", async () => {
	const clients = Effect.runSync(createBackendClientsFx());
	const releaseClientFn = vi.fn(async () => {});
	const trustedRenderer: TrustedRenderer = {
		rendererUrl: "http://127.0.0.1:1234",
		isTrustedUrlFn: () => true,
		isTrustedIpcSenderFn: () => true,
		assertTrustedIpcSenderFx: () => Effect.void,
		registerWindowFx: () => Effect.void,
	};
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
	sender.emit("did-start-navigation", {}, "http://127.0.0.1:1234/editor", true, true);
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
