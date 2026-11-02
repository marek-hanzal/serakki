// @vitest-environment jsdom
import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { createBrowserAccountFixtureFn } from "./BrowserAccountAdmission.test/fixture";
import { DocumentAccountHeader } from "~/authentication/constant/DocumentAccountHeader";
import { appOrigin } from "./CloudServerFns.test/fixture";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";

it.each([
	false,
	true,
])("rejects A save bytes under B cookies with pending focus check=%s", async (pendingFocus) => {
	const fixture = await createBrowserAccountFixtureFn();
	try {
		fixture.cloud.state.user = "account-B";
		if (pendingFocus) {
			fixture.holdSessionFn();
			window.dispatchEvent(new Event("focus"));
			await vi.waitFor(() => expect(fixture.sessionStartedFn).toHaveBeenCalledOnce());
		}
		const result = await Effect.runPromise(
			fixture.files
				.writeFx(
					"game/saves/game/current.serasave",
					Uint8Array.of(65),
					"application/octet-stream",
				)
				.pipe(Effect.result),
		);
		expect({
			result: result._tag,
			signedAccounts: fixture.signFx.mock.calls.map(([account]) => account),
			puts: fixture.puts,
		}).toEqual({
			result: "Failure",
			signedAccounts: [],
			puts: [],
		});
		expect(fixture.auth.isRevokedFn()).toBe(true);
		expect(fixture.reloadFn).toHaveBeenCalledOnce();
		expect(fixture.budgetFx).not.toHaveBeenCalled();
		await expect(fixture.auth.fetchFn("/api/my/storage")).rejects.toThrow();
	} finally {
		await fixture.closeFn();
	}
});

it.each([
	false,
	true,
])(
	"keeps a warm A grant on A and rejects renewal under B cookies with pending focus=%s",
	async (pendingFocus) => {
		const fixture = await createBrowserAccountFixtureFn();
		try {
			const saveFx = fixture.files.writeFx(
				"game/saves/game/current.serasave",
				Uint8Array.of(65),
				"application/octet-stream",
			);
			await Effect.runPromise(saveFx);
			const grants = fixture.signFx.mock.calls.length;
			expect(grants).toBeGreaterThan(0);
			fixture.cloud.state.user = "account-B";
			await Effect.runPromise(saveFx);
			expect(fixture.signFx).toHaveBeenCalledTimes(grants);
			expect(fixture.puts.map(({ path }) => path)).toEqual(
				Array(2).fill("/users/account-A/game/saves/game/current.serasave"),
			);
			fixture.signFx.mockClear();
			fixture.budgetFx.mockClear();
			fixture.advanceClockFn(3_601_000);
			if (pendingFocus) {
				fixture.holdSessionFn();
				window.dispatchEvent(new Event("focus"));
				await vi.waitFor(() => expect(fixture.sessionStartedFn).toHaveBeenCalledOnce());
			}
			expect((await Effect.runPromise(saveFx.pipe(Effect.result)))._tag).toBe("Failure");
			expect(fixture.signFx).not.toHaveBeenCalled();
			expect(fixture.budgetFx).not.toHaveBeenCalled();
			expect(fixture.puts).toHaveLength(2);
			expect(fixture.auth.isRevokedFn()).toBe(true);
		} finally {
			await fixture.closeFn();
		}
	},
);

it("constrains the real typed private RPC before reading B account data", async () => {
	const fixture = await createBrowserAccountFixtureFn();
	try {
		const { readEntitlementsFn } = await import("~/entitlement/serverfn/readEntitlementsFn");
		const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
		const cloud = await fixture.cloud.runtime.runPromise(CloudBackend);
		vi.mocked(cloud.readEntitlementsFx).mockRestore();
		const readFn = vi.spyOn(cloud.database.getExecutor(), "executeQuery").mockResolvedValue({
			rows: [],
		});
		await expect(
			readEntitlementsFn({
				fetch: fixture.auth.fetchFn,
			}),
		).resolves.toEqual([]);
		expect(readFn).toHaveBeenCalledOnce();
		readFn.mockClear();
		fixture.budgetFx.mockClear();
		fixture.cloud.state.user = "account-B";
		await expect(
			readEntitlementsFn({
				fetch: fixture.auth.fetchFn,
			}),
		).rejects.toThrow();
		expect(readFn).not.toHaveBeenCalled();
		expect(fixture.budgetFx).not.toHaveBeenCalled();
		expect(fixture.auth.user.id).toBe("account-A");
		expect(fixture.reloadFn).toHaveBeenCalledOnce();
	} finally {
		await fixture.closeFn();
	}
});

it("does not sign out B from A's old document", async () => {
	const fixture = await createBrowserAccountFixtureFn();
	try {
		fixture.cloud.state.user = "account-B";
		expect((await Effect.runPromise(fixture.auth.signOutFx.pipe(Effect.result)))._tag).toBe(
			"Failure",
		);
		expect(fixture.cloud.authRequestFn).not.toHaveBeenCalled();
		expect(fixture.cloud.state.mode).toBe("valid");
		expect(fixture.reloadFn).toHaveBeenCalledOnce();
		expect(fixture.requestLoginFn).not.toHaveBeenCalled();
	} finally {
		await fixture.closeFn();
	}
});

it.each([
	false,
	true,
])("binds lazy CDN media to A and rejects B acquisition with warm grant=%s", async (warm) => {
	const fixture = await createBrowserAccountFixtureFn();
	try {
		const url = await Effect.runPromise(
			fixture.files.urlFx("studio/projects/a/music/theme.ogg", "version-A"),
		);
		expect(fixture.mediaGrantFx).not.toHaveBeenCalled();
		const consumeFn = vi.fn((value: string) => Effect.succeed(value));
		const readFx = useMediaUrlFx(url, consumeFn);
		if (warm) {
			const first = new URL(await Effect.runPromise(readFx));
			expect(first.origin).toBe("https://private.example.test");
			expect(first.pathname.endsWith("/account-A/studio/projects/a/music/theme.ogg")).toBe(
				true,
			);
			expect(first.search).toBe("");
			expect(fixture.mediaGrantFx.mock.calls.map(([account]) => account)).toEqual([
				"account-A",
			]);
		}
		fixture.cloud.state.user = "account-B";
		if (warm) {
			await Effect.runPromise(readFx);
			expect(fixture.mediaGrantFx).toHaveBeenCalledOnce();
			fixture.advanceClockFn(3_601_000);
		}
		consumeFn.mockClear();
		fixture.mediaGrantFx.mockClear();
		fixture.signFx.mockClear();
		fixture.budgetFx.mockClear();
		expect((await Effect.runPromise(readFx.pipe(Effect.result)))._tag).toBe("Failure");
		expect(consumeFn).not.toHaveBeenCalled();
		expect(fixture.mediaGrantFx).not.toHaveBeenCalled();
		expect(fixture.signFx).not.toHaveBeenCalled();
		expect(fixture.budgetFx).not.toHaveBeenCalled();
		expect(fixture.auth.isRevokedFn()).toBe(true);
		expect(fixture.reloadFn).toHaveBeenCalledOnce();
	} finally {
		await fixture.closeFn();
	}
});

it("rejects missing or malformed constraints after session/origin but before budget and grants", async () => {
	const fixture = await createBrowserAccountFixtureFn();
	try {
		for (const expected of [
			undefined,
			"%",
		]) {
			const headers = fixture.cloud.requestFn().headers;
			headers.delete(DocumentAccountHeader);
			if (expected !== undefined) headers.set(DocumentAccountHeader, expected);
			const response = await fixture.cloud.invokeRouteFn(
				fixture.Route,
				new Request(`${appOrigin}/api/my/files`, {
					method: "POST",
					headers,
					body: JSON.stringify({
						action: "write",
						path: "a.json",
						size: 1,
					}),
				}),
			);
			expect(response.status).toBe(400);
			expect(response.headers.getSetCookie()).toHaveLength(1);
		}
		expect(fixture.signFx).not.toHaveBeenCalled();
		expect(fixture.budgetFx).not.toHaveBeenCalled();
	} finally {
		await fixture.closeFn();
	}
});

it("admits session bootstrap without a document identity and binds Welcome before its budget", async () => {
	const fixture = await createBrowserAccountFixtureFn();
	try {
		const { authSessionFn } = await import("~/authentication/serverfn/authSessionFn");
		const { registrationCompleteFn } = await import(
			"~/registration/serverfn/registrationCompleteFn"
		);
		const { gamesListFn } = await import("~/game-catalog/serverfn/gamesListFn");
		expect(fixture.requests[0]?.headers.has(DocumentAccountHeader)).toBe(false);
		fixture.budgetFx.mockImplementation(() =>
			Effect.fail(
				new Response(null, {
					status: 429,
				}),
			),
		);
		const request = fixture.cloud.requestFn();
		request.headers.delete(DocumentAccountHeader);
		const session = await fixture.cloud.invokeFn(authSessionFn, undefined, request);
		expect(session.status).toBe(429);
		expect(fixture.budgetFx).toHaveBeenCalledOnce();
		fixture.budgetFx.mockClear();
		const registration = await fixture.cloud.invokeFn(
			registrationCompleteFn,
			undefined,
			request,
		);
		expect(registration.status).toBe(400);
		expect(fixture.budgetFx).not.toHaveBeenCalled();
		expect((await fixture.cloud.invokeFn(registrationCompleteFn)).status).toBe(429);
		expect(fixture.budgetFx).toHaveBeenCalledOnce();
		const changed = fixture.cloud.requestFn();
		fixture.cloud.state.user = "account-B";
		expect(
			(await fixture.cloud.invokeFn(registrationCompleteFn, undefined, changed)).status,
		).toBe(409);
		expect(fixture.budgetFx).toHaveBeenCalledOnce();
		expect((await fixture.cloud.invokeFn(gamesListFn)).status).toBe(429);
		expect(fixture.signFx).not.toHaveBeenCalled();
	} finally {
		await fixture.closeFn();
	}
});

it("pins exact non-ASCII and unpaired-surrogate account IDs and interactions Request/init headers without accepting overrides", async () => {
	const fixture = await createBrowserAccountFixtureFn("účet\ud800");
	try {
		const { readEntitlementsFn } = await import("~/entitlement/serverfn/readEntitlementsFn");
		const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
		const cloud = await fixture.cloud.runtime.runPromise(CloudBackend);
		vi.mocked(cloud.readEntitlementsFx).mockRestore();
		vi.spyOn(cloud.database.getExecutor(), "executeQuery").mockResolvedValue({
			rows: [],
		});
		const result = await readEntitlementsFn({
			fetch: (input, init) => {
				const request = new Request(
					input instanceof Request ? input : new URL(String(input), appOrigin),
					init,
				);
				request.headers.set("x-request", "kept");
				request.headers.set(DocumentAccountHeader, "spoofed");
				return fixture.auth.fetchFn(request, {
					headers: {
						"x-init": "kept",
						[DocumentAccountHeader]: "spoofed-again",
					},
				});
			},
		});
		expect(result).toEqual([]);
		const incoming = fixture.requests.at(-1);
		expect(incoming?.headers.get("x-request")).toBe("kept");
		expect(incoming?.headers.get("x-init")).toBe("kept");
		expect(
			JSON.parse(decodeURIComponent(incoming?.headers.get(DocumentAccountHeader) ?? "")),
		).toBe(fixture.auth.user.id);
		expect(fixture.budgetFx.mock.calls[0]?.[1].id).toBe(fixture.auth.user.id);
	} finally {
		await fixture.closeFn();
	}
});
