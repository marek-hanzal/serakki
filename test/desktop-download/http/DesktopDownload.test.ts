import "~test/application-backend/serverfn/mockStartServerFunctions";
import { createHmac } from "node:crypto";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import {
	appOrigin,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";

it("records admitted files while repeated issuance still reads current entitlement and renews signed access", async () => {
	vi.stubEnv("SERAKKI_PUBLIC_ORIGIN", "https://public.example.test");
	vi.stubEnv("SERAKKI_PREMIUM_ORIGIN", "https://premium.example.test");
	vi.stubEnv("SERAKKI_PREMIUM_KEY", "download-test-key");
	const features = [
		"mini",
		"serakki",
		"studio",
		"serapack-mini",
		"serapack-serakki",
	];
	const fixture = await createCloudFixtureFn({
		user: "player-a",
		mockUserAdmission: true,
		features,
		sessionCookies: [
			"renewed=session; Path=/; HttpOnly; Secure",
		],
	});
	const { Route: accountRoute } = await import("~/@routes/api/my");
	const { Route } = await import("~/@routes/api/my/download");
	Route.options.getParentRoute = () => accountRoute;
	const invokeFn = (file: string, method = "POST") =>
		fixture.invokeRouteFn(
			Route,
			new Request(`${appOrigin}/api/my/download`, {
				method,
				headers: {
					...Object.fromEntries(fixture.requestFn(method).headers),
					"Content-Type": "application/json",
				},
				body:
					method === "POST"
						? JSON.stringify({
								file,
							})
						: undefined,
			}),
		);
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	const noticeFn = vi.spyOn(cloud.contracts, "requireNoticeFx").mockReturnValue(Effect.void);
	const { PurchaseContractNoticeError } = await import(
		"~/purchase-contract/error/PurchaseContractNoticeError"
	);
	const readFn = vi.mocked(cloud.readEntitlementsFx);
	const auditFn = vi.spyOn(cloud.database.getExecutor(), "executeQuery").mockResolvedValue({
		rows: [],
	});
	const fetchFn = vi.spyOn(globalThis, "fetch");
	noticeFn.mockReturnValueOnce(
		Effect.fail(
			new PurchaseContractNoticeError({
				reason: "pending",
			}),
		),
	);
	expect((await invokeFn("serakki-x64.exe")).status).toBe(409);
	expect(auditFn).not.toHaveBeenCalled();
	expect(readFn).not.toHaveBeenCalled();

	expect((await invokeFn("serakki-mini-x64.exe")).status).toBe(403);
	expect((await invokeFn("serakki-x64.exe")).status).toBe(403);
	features.push("desktop-mini");
	const noticesBeforeMini = noticeFn.mock.calls.length;
	const mini = await invokeFn("serakki-mini-x64.exe");
	expect(noticeFn).toHaveBeenCalledTimes(noticesBeforeMini);
	expect(mini.status).toBe(200);
	const miniData = await mini.json();
	expect(miniData.url).toBe("https://public.example.test/download/serakki-mini-x64.exe");
	expect(mini.headers.get("Cache-Control")).toContain("no-store");
	expect(mini.headers.get("Referrer-Policy")).toContain("no-referrer");
	expect(mini.headers.getSetCookie()).toEqual([
		"renewed=session; Path=/; HttpOnly; Secure",
	]);
	expect((await invokeFn("serakki-x64.exe")).status).toBe(403);
	features.splice(features.indexOf("desktop-mini"), 1, "desktop-serakki");
	expect((await invokeFn("serakki-mini-x64.exe")).status).toBe(403);
	const paid = await invokeFn("serakki-x64.exe");
	expect(paid.status).toBe(200);
	const url = new URL((await paid.json()).url);
	expect(url.origin).toBe("https://premium.example.test");
	expect(url.pathname).toBe("/download/serakki-x64.exe");
	const expires = Number(url.searchParams.get("expires"));
	expect(expires - Math.floor(Date.now() / 1000)).toBeGreaterThanOrEqual(3598);
	expect(expires - Math.floor(Date.now() / 1000)).toBeLessThanOrEqual(3600);
	expect(url.searchParams.get("token")).toBe(
		`HS256-${createHmac("sha256", "download-test-key").update(`${url.pathname}${expires}`).digest("base64url")}`,
	);
	expect(url.searchParams.has("token_path")).toBe(false);
	const nowFn = vi.spyOn(Date, "now").mockReturnValue((expires - 3600 + 600) * 1000);
	try {
		const repeat = await invokeFn("serakki-x64.exe");
		expect(repeat.status).toBe(200);
		const destination = new URL((await repeat.json()).url);
		expect(Number(destination.searchParams.get("expires"))).toBe(expires + 600);
		expect(destination.searchParams.get("token")).not.toBe(url.searchParams.get("token"));
	} finally {
		nowFn.mockRestore();
	}
	features.splice(features.indexOf("desktop-serakki"), 1);
	expect((await invokeFn("serakki-x64.exe")).status).toBe(403);
	for (const call of readFn.mock.calls)
		expect(call).toEqual([
			"player-a",
		]);
	expect(readFn).toHaveBeenCalledTimes(8);
	expect(fetchFn).not.toHaveBeenCalled();
	const audited = auditFn.mock.calls.map(([query]) => query.parameters);
	expect(audited).toHaveLength(3);
	expect(audited[0]).toEqual([
		"player-a",
		miniData.url,
	]);
	for (const entry of audited.slice(1))
		expect(entry).toEqual([
			"player-a",
			`${url.origin}${url.pathname}`,
		]);
	expect((await invokeFn("serakki-x64.exe", "GET")).status).toBe(405);
	fixture.state.mode = "none";
	expect((await invokeFn("serakki-mini-x64.exe")).status).toBe(401);
});

it("rejects unknown files and fails closed on SQL or signer errors without a destination", async () => {
	vi.stubEnv("SERAKKI_PUBLIC_ORIGIN", "https://public.example.test");
	vi.stubEnv("SERAKKI_PREMIUM_ORIGIN", "https://premium.example.test");
	vi.stubEnv("SERAKKI_PREMIUM_KEY", "download-test-key");
	const fixture = await createCloudFixtureFn({
		user: "player-a",
		mockUserAdmission: true,
		features: [
			"desktop-serakki",
			"desktop-mini",
		],
	});
	const { Route: accountRoute } = await import("~/@routes/api/my");
	const { Route } = await import("~/@routes/api/my/download");
	Route.options.getParentRoute = () => accountRoute;
	const invokeFn = (file: string) =>
		fixture.invokeRouteFn(
			Route,
			new Request(`${appOrigin}/api/my/download`, {
				method: "POST",
				headers: {
					...Object.fromEntries(fixture.requestFn("POST").headers),
					"Content-Type": "application/json",
				},
				body: JSON.stringify({
					file,
				}),
			}),
		);
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	vi.spyOn(cloud.contracts, "requireNoticeFx").mockReturnValue(Effect.void);
	const auditFn = vi.spyOn(cloud.database.getExecutor(), "executeQuery").mockResolvedValue({
		rows: [],
	});
	const unknown = await invokeFn("serakki-x64.zip");
	expect(unknown.status).toBe(400);
	expect(unknown.headers.has("Location")).toBe(false);
	expect(auditFn).not.toHaveBeenCalled();
	vi.stubEnv("SERAKKI_PREMIUM_KEY", "");
	expect((await invokeFn("serakki-x64.exe")).status).toBe(503);
	vi.mocked(cloud.readEntitlementsFx).mockReturnValue(Effect.fail(new Error("SQL unavailable")));
	const unavailable = await invokeFn("serakki-mini-x64.exe");
	expect(unavailable.status).toBe(503);
	expect(unavailable.headers.has("Location")).toBe(false);
	vi.mocked(cloud.readEntitlementsFx).mockReturnValue(
		Effect.succeed([
			{
				product: "prod_fixture",
				code: "fixture",
				feature: "desktop-mini",
			},
		]),
	);
	auditFn.mockRejectedValue(new Error("Audit failed"));
	const auditFailed = await invokeFn("serakki-mini-x64.exe");
	expect(auditFailed.status).toBe(503);
	expect(await auditFailed.text()).not.toContain("https://public.example.test");
});
