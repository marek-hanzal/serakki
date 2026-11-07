import "~test/application-backend/serverfn/mockStartServerFunctions";
import { expect, it, vi } from "vitest";
import {
	appOrigin,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";
import { RemoteFileAccessSchema } from "~/remote-filesystem/schema/RemoteFileAccessSchema";

it("binds single and batched signing operations to the live admitted account", async () => {
	vi.stubEnv(
		"SERAKKI_USER_DATA_STORAGE",
		JSON.stringify({
			endpoint: "https://de-s3.storage.example.test",
			region: "de",
			bucket: "account-data",
			accessKeyId: "account-data",
			secretAccessKey: "server-only-secret",
		}),
	);
	const fixture = await createCloudFixtureFn({
		user: "alice",
		mockUserAdmission: true,
		features: [
			"studio",
			"mini",
			"serakki",
		],
	});
	const { Route: accountRoute } = await import("~/@routes/api/my");
	const { Route } = await import("~/@routes/api/my/files");
	Route.options.getParentRoute = () => accountRoute;
	const requestFn = (data: unknown) =>
		new Request(`${appOrigin}/api/my/files?user=bob`, {
			method: "POST",
			headers: fixture.requestFn("POST").headers,
			body: JSON.stringify(data),
		});
	const response = await fixture.invokeRouteFn(
		Route,
		requestFn({
			action: "write",
			size: 3,
			path: "studio/projects/a/game.json",
			contentType: "application/json",
		}),
	);
	expect(response.status).toBe(200);
	const access = RemoteFileAccessSchema.parse(await response.json());
	expect(access.method).toBe("PUT");
	expect(new URL(access.url).pathname).toBe("/account-data/alice/studio/projects/a/game.json");
	expect(access.prefix).toBe("alice/");
	expect(response.headers.get("cache-control")).toContain("no-store");
	expect(response.headers.get("referrer-policy")).toBe("no-referrer");
	expect(
		(
			await fixture.invokeRouteFn(
				Route,
				requestFn({
					action: "write",
					size: 3,
					path: "game.json",
					userId: "bob",
				}),
			)
		).status,
	).toBe(400);
	const batch = await fixture.invokeRouteFn(
		Route,
		requestFn([
			{
				action: "read",
				path: "studio/projects/a/a.json",
			},
			{
				action: "remove",
				path: "studio/projects/a/b.json",
			},
		]),
	);
	expect(batch.status).toBe(200);
	const grants = RemoteFileAccessSchema.array().parse(await batch.json());
	expect(grants.map((grant) => grant.method)).toEqual([
		"GET",
		"DELETE",
	]);
	expect(grants.every((grant) => grant.prefix === "alice/")).toBe(true);
	fixture.state.mode = "none";
	expect(
		(
			await fixture.invokeRouteFn(
				Route,
				requestFn({
					action: "list",
					path: "",
				}),
			)
		).status,
	).toBe(401);
});
