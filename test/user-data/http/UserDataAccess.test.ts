import "~test/application-backend/serverfn/mockStartServerFunctions";
import { Pool } from "pg";
import { expect, it, vi } from "vitest";
import { invokeServerRouteTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import {
	appOrigin,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";
import { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";

it("grants only the live account directory after admission without caller-selected scope", async () => {
	vi.stubEnv("SERAKKI_USER_DATA_ORIGIN", "https://my.example.test");
	vi.stubEnv("SERAKKI_USER_DATA_KEY", "review-only-key");
	const connectFn = vi.spyOn(Pool.prototype, "connect");
	const fixture = await createCloudFixtureFn({
		user: "player-a",
		mockUserAdmission: true,
		features: [
			"studio",
			"mini",
			"serakki",
		],
	});
	await import("~/_route");
	const { Route } = await import("~/@routes/api/my/storage");
	const response = await invokeServerRouteTestFn(
		Route,
		new Request(`${appOrigin}/api/my/storage?user=player-b&prefix=/player-b/`, {
			headers: fixture.requestFn("GET").headers,
		}),
	);
	expect(response.status).toBe(200);
	const access = BunnyDirectoryAccessSchema.parse(await response.json());
	expect(access.prefix).toBe("/player-a/editor/");
	expect(access.baseUrl).toContain("token_path=%2Fplayer-a%2Feditor%2F");
	expect(access.baseUrl).not.toContain("player-b");
	expect(response.headers.get("cache-control")).toContain("no-store");
	expect(response.headers.get("referrer-policy")).toBe("no-referrer");
	expect(connectFn).not.toHaveBeenCalled();
	const now = Math.floor(Date.now() / 1000);
	expect(access.expiresAt).toBeGreaterThan(now);
	expect(access.expiresAt).toBeLessThanOrEqual(now + 3600);

	for (const mode of [
		"none",
		"expired",
		"mismatch",
		"unverified",
	] as const) {
		fixture.state.mode = mode;
		expect((await invokeServerRouteTestFn(Route, fixture.requestFn("GET"))).status).toBe(401);
	}
	fixture.state.mode = "unavailable";
	expect((await invokeServerRouteTestFn(Route, fixture.requestFn("GET"))).status).toBe(503);
	fixture.state.mode = "valid";
	expect(
		(await invokeServerRouteTestFn(Route, fixture.requestFn("GET", "https://other.test")))
			.status,
	).toBe(403);
	for (const method of [
		"HEAD",
		"POST",
		"PUT",
		"DELETE",
	])
		expect((await invokeServerRouteTestFn(Route, fixture.requestFn(method))).status).toBe(405);
	fixture.state.mode = "none";
	for (const method of [
		"GET",
		"HEAD",
		"POST",
	])
		expect((await invokeServerRouteTestFn(Route, fixture.requestFn(method))).status).toBe(401);
});

it("keeps public startup available and fails issuance closed without the runtime key", async () => {
	vi.stubEnv("SERAKKI_USER_DATA_ORIGIN", "https://my.example.test");
	vi.stubEnv("SERAKKI_USER_DATA_KEY", "");
	const fixture = await createCloudFixtureFn({
		user: "player-a",
		mockUserAdmission: true,
		features: [
			"studio",
			"mini",
			"serakki",
		],
	});
	await import("~/_route");
	const { Route } = await import("~/@routes/api/my/storage");
	expect((await fixture.healthFn()).status).toBe(200);
	expect((await invokeServerRouteTestFn(Route, fixture.requestFn("GET"))).status).toBe(503);
});
