import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import {
	appOrigin,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";

it("rejects unknown or unavailable files and fails closed on SQL or signer errors without a destination", async () => {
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
	await import("~/_route");
	const { Route } = await import("~/@routes/api/my/download");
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
	const unknown = await invokeFn("serakki-x64.zip");
	expect(unknown.status).toBe(400);
	expect(unknown.headers.has("Location")).toBe(false);
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	vi.spyOn(cloud.contracts, "requireNoticeFx").mockReturnValue(Effect.void);
	const auditFn = vi.spyOn(cloud.database.getExecutor(), "executeQuery").mockResolvedValue({
		rows: [],
	});
	for (const file of [
		"serakki-mini-x64.AppImage",
		"serakki-x64.AppImage",
	]) {
		const blocked = await invokeFn(file);
		expect(blocked.status).toBe(400);
		expect(blocked.headers.has("Location")).toBe(false);
		expect(await blocked.text()).not.toContain("https://");
	}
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
