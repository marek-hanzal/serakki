import "~test/application-backend/serverfn/mockStartServerFunctions";
import { expect, it, vi } from "vitest";
import {
	appOrigin,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";
import { BunnyDirectoryAccessSchema } from "~/resource-delivery/schema/BunnyDirectoryAccessSchema";

it("grants only the live account directory after admission without caller-selected scope", async () => {
	vi.stubEnv("SERAKKI_USER_DATA_ORIGIN", "https://my.example.test");
	vi.stubEnv("SERAKKI_USER_DATA_KEY", "review-only-key");
	const fixture = await createCloudFixtureFn({
		user: "player-a",
		mockUserAdmission: true,
		features: [
			"studio",
			"mini",
			"serakki",
		],
	});
	const { Route: accountRoute } = await import("~/@routes/api/my");
	const { Route } = await import("~/@routes/api/my/storage");
	Route.options.getParentRoute = () => accountRoute;
	const response = await fixture.invokeRouteFn(
		Route,
		new Request(`${appOrigin}/api/my/storage?user=player-b&prefix=/player-b/`, {
			headers: fixture.requestFn("GET").headers,
		}),
	);
	expect(response.status).toBe(200);
	const access = BunnyDirectoryAccessSchema.parse(await response.json());
	expect(access.prefix).toBe("/player-a/studio/");
	expect(access.baseUrl).toContain("token_path=%2Fplayer-a%2Fstudio%2F");
	expect(access.baseUrl).not.toContain("player-b");

	fixture.state.mode = "none";
	expect((await fixture.invokeRouteFn(Route, fixture.requestFn("GET"))).status).toBe(401);
});
