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
	const requestFn = (data: unknown, method = "POST", origin = appOrigin) =>
		new Request(`${appOrigin}/api/my/files?user=bob`, {
			method,
			headers: fixture.requestFn(method, origin).headers,
			body: method === "POST" ? JSON.stringify(data) : undefined,
		});
	const response = await invokeServerRouteTestFn(
		Route,
		requestFn({
			action: "write",
			size: 3,
			path: "editor/projects/a/game.json",
			contentType: "application/json",
		}),
	);
	expect(response.status).toBe(200);
	const access = RemoteFileAccessSchema.parse(await response.json());
	expect(access.method).toBe("PUT");
	expect(new URL(access.url).pathname).toBe("/account-data/alice/editor/projects/a/game.json");
	expect(new URL(access.url).searchParams.has("x-amz-checksum-crc32")).toBe(false);
	expect(access.prefix).toBe("alice/");
	expect(response.headers.get("cache-control")).toContain("no-store");
	expect(response.headers.get("referrer-policy")).toBe("no-referrer");
	for (const data of [
		{
			action: "write",
			path: "game.json",
		},
		{
			action: "write",
			path: "large.avif",
			size: 32 * 1024 * 1024 + 1,
		},
		{
			action: "write",
			size: 3,
			path: "../bob/game.json",
		},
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
	expect(
		(
			await invokeServerRouteTestFn(
				Route,
				requestFn(
					{
						action: "list",
						path: "",
					},
					"POST",
					"https://other.test",
				),
			)
		).status,
	).toBe(403);
	for (const method of [
		"PUT",
		"DELETE",
	])
		expect((await invokeServerRouteTestFn(Route, requestFn(undefined, method))).status).toBe(
			405,
		);
	for (const method of [
		"GET",
		"HEAD",
	]) {
		const media = await invokeServerRouteTestFn(
			Route,
			new Request(
				`${appOrigin}/api/my/files?path=${encodeURIComponent("editor/projects/a/artwork/%2F.avif")}&version=changed&user=bob`,
				{
					method,
					headers: fixture.requestFn(method).headers,
				},
			),
		);
		expect(media.status).toBe(307);
		expect(await media.text()).toBe("");
		expect(new URL(media.headers.get("location") ?? "").pathname).toBe(
			"/account-data/alice/editor/projects/a/artwork/%252F.avif",
		);
		expect(media.headers.get("cache-control")).toContain("no-store");
	}
	const batch = await invokeServerRouteTestFn(
		Route,
		requestFn([
			{
				action: "read",
				path: "editor/projects/a/a.json",
			},
			{
				action: "remove",
				path: "editor/projects/a/b.json",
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
	expect(
		(
			await invokeServerRouteTestFn(
				Route,
				requestFn(
					Array.from(
						{
							length: 65,
						},
						() => ({
							action: "read",
							path: "editor/projects/a/a.json",
						}),
					),
				),
			)
		).status,
	).toBe(400);
	for (const mode of [
		"none",
		"expired",
		"mismatch",
		"unverified",
	] as const) {
		fixture.state.mode = mode;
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
		expect(
			(
				await invokeServerRouteTestFn(
					Route,
					new Request(`${appOrigin}/api/my/files?path=a.json`, {
						headers: fixture.requestFn("GET").headers,
					}),
				)
			).status,
		).toBe(401);
	}
	fixture.state.mode = "unavailable";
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
	).toBe(503);
});

it("keeps public startup available while unconfigured signing fails closed", async () => {
	vi.stubEnv("SERAKKI_USER_DATA_STORAGE", "");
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
	expect((await fixture.healthFn()).status).toBe(200);
	expect(
		(
			await invokeServerRouteTestFn(
				Route,
				new Request(`${appOrigin}/api/my/files`, {
					method: "POST",
					headers: fixture.requestFn().headers,
					body: JSON.stringify({
						action: "list",
						path: "editor/projects/",
					}),
				}),
			)
		).status,
	).toBe(503);
});
