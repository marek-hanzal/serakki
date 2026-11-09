// @vitest-environment jsdom
import { Effect, Result } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EntitlementError } from "~/entitlement/error/EntitlementError";
import { MyCatalogAtom } from "~/my/atom/MyCatalogAtom";
import {
	createCatalogFn,
	createCleanupFn,
	createFixtureFn,
} from "./useMyCatalogController.test/fixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: ReturnType<typeof createFixtureFn>;
beforeEach(() => {
	fixture = createFixtureFn();
});
afterEach(async () => fixture.closeFn());

it.each([
	"catalog",
	"registry",
	"leave",
] as const)(
	"rejects a retained retry after %s replacement before touching the retired registry",
	async (boundary) => {
		const first = createCatalogFn("account-A");
		const second = createCatalogFn("account-B");
		await fixture.renderFn({
			catalog: first.catalog,
		});
		const staleFn = fixture.readOutputFn().retryFn;
		if (boundary === "catalog")
			await fixture.renderFn({
				catalog: second.catalog,
			});
		if (boundary === "registry")
			await fixture.renderFn({
				catalog: first.catalog,
				registry: AtomRegistry.make(),
			});
		if (boundary === "leave") {
			await fixture.renderFn({
				catalog: first.catalog,
				show: false,
			});
			fixture.registry.dispose();
		}
		await act(() => expect(staleFn).not.toThrow());
		expect(first.refreshFn).not.toHaveBeenCalled();
		expect(second.refreshFn).not.toHaveBeenCalled();
		if (boundary !== "leave") {
			await act(() => fixture.readOutputFn().retryFn());
			expect((boundary === "catalog" ? second : first).refreshFn).toHaveBeenCalledOnce();
		}
	},
);

it("keeps one native pending admission and retries failed reconciliation without replacing the account projection", async () => {
	const account = createCatalogFn("account-A");
	const response = Promise.withResolvers<void>();
	account.refreshFn.mockReturnValueOnce(Effect.promise(() => response.promise));
	await fixture.renderFn({
		catalog: account.catalog,
	});
	expect(fixture.readOutputFn().retryBlocked).toBe(false);
	const retryFn = fixture.readOutputFn().retryFn;
	const departure = Promise.withResolvers<void>();
	fixture.router.routesById["/my/hub"].options.loader = () => departure.promise;
	try {
		await act(() => {
			void fixture.router.navigate({
				to: "/my/hub",
			});
			retryFn();
		});
		expect(fixture.router.state.status).toBe("pending");
		expect(account.refreshFn).not.toHaveBeenCalled();
		expect(account.readFn).toHaveBeenCalledOnce();
		expect(fixture.readOutputFn().retryBlocked).toBe(true);
		await act(async () => {
			fixture.router.history.back();
			await fixture.router.load();
		});
		expect(fixture.router.state.location.pathname).toBe("/my/serakki/home");
		expect(fixture.router.state.status).toBe("idle");
	} finally {
		await act(() => departure.resolve());
	}
	await act(() => {
		retryFn();
		retryFn();
	});
	expect(account.refreshFn).toHaveBeenCalledOnce();
	expect(fixture.readOutputFn().retryBlocked).toBe(true);
	expect(account.readFn).toHaveBeenCalledOnce();
	const leaving = Promise.withResolvers<void>();
	fixture.router.routesById["/my/hub"].options.loader = () => leaving.promise;
	try {
		await act(() => {
			void fixture.router.navigate({
				to: "/my/hub",
			});
		});
		await act(() => response.resolve());
		expect(fixture.router.state.status).toBe("pending");
		expect(account.readFn).toHaveBeenCalledTimes(2);
		expect(fixture.readOutputFn().retryBlocked).toBe(true);
		await act(() => retryFn());
		expect(account.refreshFn).toHaveBeenCalledOnce();
		await act(async () => {
			fixture.router.history.back();
			await fixture.router.load();
		});
	} finally {
		await act(() => leaving.resolve());
	}
	expect(fixture.readOutputFn().retryBlocked).toBe(false);
	expect(account.readFn).toHaveBeenCalledTimes(2);
	account.refreshFn.mockReturnValueOnce(
		Effect.fail(
			new EntitlementError({
				reason: "unavailable",
			}),
		),
	);
	await act(() => fixture.readOutputFn().retryFn());
	expect(fixture.readOutputFn().refreshFailed).toBe(true);
	expect(fixture.readOutputFn().retryBlocked).toBe(false);
	expect(fixture.readOutputFn().entitlements[0]?.product).toBe("account-A");
	await act(() => fixture.readOutputFn().retryFn());
	expect(account.refreshFn).toHaveBeenCalledTimes(3);
	expect(fixture.readOutputFn().refreshFailed).toBe(false);
});

it.each([
	"removed",
	"disposed",
] as const)(
	"does not recreate a %s projection when interrupted refresh cleanup finishes late",
	async (boundary) => {
		const first = createCatalogFn("account-A");
		const second = createCatalogFn("account-B");
		const cleanup = createCleanupFn();
		first.refreshFn.mockReturnValueOnce(Effect.never.pipe(Effect.ensuring(cleanup.cleanupFx)));
		await fixture.renderFn({
			catalog: first.catalog,
		});
		await act(() => fixture.readOutputFn().retryFn());
		await fixture.renderFn({
			catalog: second.catalog,
		});
		await cleanup.started.promise;
		const oldAtom = MyCatalogAtom(first.catalog);
		await vi.waitFor(() => expect(fixture.registry.getNodes().has(oldAtom)).toBe(false));
		if (boundary === "disposed") {
			await fixture.renderFn({
				catalog: second.catalog,
				show: false,
			});
			fixture.registry.dispose();
		}
		const refreshSpy = vi.spyOn(fixture.registry, "refresh");
		try {
			await act(async () => {
				cleanup.released.resolve();
				await cleanup.finished.promise;
			});
			expect(refreshSpy.mock.calls.some(([atom]) => atom === oldAtom)).toBe(false);
			expect(fixture.registry.getNodes().has(oldAtom)).toBe(false);
			expect(first.refreshFn).toHaveBeenCalledOnce();
			expect(second.refreshFn).not.toHaveBeenCalled();
			if (boundary !== "disposed")
				expect(fixture.readOutputFn().entitlements[0]?.product).toBe("account-B");
		} finally {
			cleanup.released.resolve();
		}
	},
);

it("still refreshes a surviving shared projection after the initiating view leaves and domain cleanup settles", async () => {
	const account = createCatalogFn("account-A");
	const cleanup = createCleanupFn();
	account.refreshFn.mockReturnValueOnce(Effect.never.pipe(Effect.ensuring(cleanup.cleanupFx)));
	await fixture.renderFn({
		catalog: account.catalog,
		shared: account.catalog,
	});
	expect(fixture.container.querySelector("output")?.textContent).toBe("account-A");
	await act(() => fixture.readOutputFn().retryFn());
	await fixture.renderFn({
		catalog: account.catalog,
		shared: account.catalog,
		show: false,
	});
	await cleanup.started.promise;
	try {
		expect(fixture.registry.getNodes().has(MyCatalogAtom(account.catalog))).toBe(true);
		account.readFn.mockReturnValueOnce({
			sources: [],
			products: Result.succeed([]),
			entitlements: Result.succeed([]),
		});
		await act(async () => {
			cleanup.released.resolve();
			await cleanup.finished.promise;
		});
		expect(account.readFn).toHaveBeenCalledTimes(2);
		expect(fixture.container.textContent).toBe("");
	} finally {
		cleanup.released.resolve();
	}
});
