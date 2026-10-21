import "~test/application-backend/serverfn/mockStartServerFunctions";
import { expect, it, vi } from "vitest";
import { invokeServerRouteTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import {
	appOrigin,
	createCloudFixtureFn,
} from "~test/authentication/http/CloudServerFns.test/fixture";
import { RemoteFileAccessSchema } from "~/remote-filesystem/schema/RemoteFileAccessSchema";

it("signs only live account operations after inherited admission and rejects file payloads", async () => {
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
	const options = {
		user: "alice",
		mockUserAdmission: true,
		features: [
			"studio",
			"mini",
			"serakki",
		],
	};
	const fixture = await createCloudFixtureFn(options);
	await import("~/_route");
	const { Route } = await import("~/@routes/api/my/files");
	const requestFn = (data: unknown) =>
		new Request(`${appOrigin}/api/my/files?user=bob`, {
			method: "POST",
			headers: fixture.requestFn("POST").headers,
			body: JSON.stringify(data),
		});
	const response = await invokeServerRouteTestFn(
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
	for (const data of [
		{
			action: "write",
			size: 3,
			path: "game.json",
			bytes: "do not proxy this",
		},
		{
			action: "write",
			size: 3,
			path: "game.json",
			userId: "bob",
		},
	])
		expect((await invokeServerRouteTestFn(Route, requestFn(data))).status).toBe(400);
	expect(
		(
			await invokeServerRouteTestFn(
				Route,
				requestFn({
					action: "write",
					size: 3,
					path: "x".repeat(132_000),
				}),
			)
		).status,
	).toBe(413);
	const batch = await invokeServerRouteTestFn(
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
			await invokeServerRouteTestFn(
				Route,
				requestFn({
					action: "list",
					path: "",
				}),
			)
		).status,
	).toBe(401);
});
