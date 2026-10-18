// @vitest-environment jsdom

import { Deferred, Effect } from "effect";
import { act } from "react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { createFixtureFn } from "./RefreshCallback.test/fixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

it.each([
	"departure",
	"project replacement",
	"A to B to A",
	"blocked",
] as const)(
	"rejects retained Refresh after %s without discarding the current draft",
	async (retirement) => {
		fixture = await createFixtureFn();
		const f = fixture;
		const oldRefreshFn = f.readControllerFn().refreshFn;
		if (retirement === "departure") await f.navigateFn("/outside");
		else if (retirement === "blocked")
			await f.renderFn({
				blocked: true,
				visible: true,
			});
		else {
			await f.navigateFn("/desktop/studio/refresh-b");
			if (retirement === "A to B to A") await f.navigateFn("/desktop/studio/refresh-a");
		}
		const discardFn = await f.registerDraftFn();
		await f.invokeFn(oldRefreshFn);
		await f.settleFn();
		expect(discardFn).not.toHaveBeenCalled();
		expect(f.unsaved.getSnapshotFn().hasDirtySession).toBe(true);
		expect(f.refreshProjectFn).not.toHaveBeenCalled();
	},
);

it("keeps the accepted Refresh pending when the same callback is invoked again", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	const release = Deferred.makeUnsafe<void>();
	const response = f.refreshProjectFn.getMockImplementation()!;
	f.refreshProjectFn.mockImplementation(async (request) => {
		await Effect.runPromise(Deferred.await(release));
		return response(request);
	});
	const refreshFn = f.readControllerFn().refreshFn;
	try {
		await f.invokeFn(refreshFn);
		await vi.waitFor(() => expect(f.refreshProjectFn).toHaveBeenCalledOnce());
		await f.invokeFn(refreshFn);
		expect(f.readControllerFn().pending).toBe(true);
		expect(f.readControllerFn().error).toBeUndefined();
		expect(f.refreshProjectFn).toHaveBeenCalledOnce();
	} finally {
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
		});
		await f.settleFn();
	}
	expect(f.readControllerFn().pending).toBe(false);
	expect(f.readControllerFn().error).toBeUndefined();
});

it("keeps accepted Refresh settlement and navigation admission after the callback view retires", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	const release = Deferred.makeUnsafe<void>();
	const response = f.refreshProjectFn.getMockImplementation()!;
	f.refreshProjectFn.mockImplementation(async (request) => {
		await Effect.runPromise(Deferred.await(release));
		return response(request);
	});
	const discardFn = await f.registerDraftFn();
	try {
		await f.invokeFn();
		await vi.waitFor(() => expect(f.refreshProjectFn).toHaveBeenCalledOnce());
		await act(async () => {
			void f.router.navigate({
				href: "/desktop/studio/refresh-b",
			});
			await Promise.resolve();
		});
		expect(f.router.state.location.pathname).toBe("/desktop/studio/refresh-a");
		await f.renderFn({
			blocked: false,
			visible: false,
		});
		expect(f.admission.isNavigationBlockedFn()).toBe(true);
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
		});
		await f.settleFn();
		expect(discardFn).toHaveBeenCalledOnce();
		expect(RendererAtomRegistry.get(EditorProjectAtom(f.project.projectId))?.revision).toBe(2);
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await f.settleFn();
	}
});

it("does not let a retired Refresh completion navigate a later visit to the same project", async () => {
	fixture = await createFixtureFn();
	const f = fixture;
	const release = Deferred.makeUnsafe<void>();
	const response = f.refreshProjectFn.getMockImplementation()!;
	f.refreshProjectFn.mockImplementation(async (request) => {
		await Effect.runPromise(Deferred.await(release));
		const result = await response(request);
		return {
			...result,
			value: {
				...result.value,
				projectId: "refresh-b",
			},
		};
	});
	try {
		await f.invokeFn();
		await vi.waitFor(() => expect(f.refreshProjectFn).toHaveBeenCalledOnce());
		await f.renderFn({
			blocked: false,
			visible: false,
		});
		await f.renderFn();
		await act(async () => {
			Effect.runSync(Deferred.succeed(release, undefined));
		});
		await f.settleFn();
		expect(f.router.state.location.pathname).toBe("/desktop/studio/refresh-a");
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await f.settleFn();
	}
});
