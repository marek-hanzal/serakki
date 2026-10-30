import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import {
	appOrigin,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";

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
