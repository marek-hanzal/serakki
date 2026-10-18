import { S3Client } from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createUserDataFileSignerFx } from "~/user-data/fx/createUserDataFileSignerFx";

const createSignerFn = () =>
	Effect.runPromise(
		createUserDataFileSignerFx({
			client: new S3Client({
				endpoint: "https://de-s3.storage.example.test",
				region: "de",
				forcePathStyle: true,
				requestChecksumCalculation: "WHEN_REQUIRED",
				credentials: {
					accessKeyId: "account-data",
					secretAccessKey: "server-only-secret",
				},
			}),
			bucket: "account-data",
		}),
	);

it("binds exact account, object operation and listing pagination into expiring URLs", async () => {
	const signer = await createSignerFn();
	const signatures = new Set<string>();
	for (const action of [
		"read",
		"write",
		"stat",
		"remove",
	] as const) {
		const access = await Effect.runPromise(
			signer.signFx(
				"alice",
				action === "write"
					? {
							action,
							size: 3,
							path: "game/save.serasave",
						}
					: {
							action,
							path: "game/save.serasave",
						},
			),
		);
		const url = new URL(access.url);
		expect(url.pathname).toBe("/account-data/alice/game/save.serasave");
		expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
		expect(access.prefix).toBe("alice/");
		expect(access.method).toBe(
			{
				read: "GET",
				write: "PUT",
				stat: "HEAD",
				remove: "DELETE",
			}[action],
		);
		expect(access.url).not.toContain("server-only-secret");
		signatures.add(url.searchParams.get("X-Amz-Signature") ?? "");
	}
	expect(signatures.size).toBe(4);
	const page = await Effect.runPromise(
		signer.signFx("alice", {
			action: "list",
			path: "editor/projects/%2Fproject/",
			continuationToken: "opaque+/=",
		}),
	);
	const url = new URL(page.url);
	expect(url.searchParams.get("prefix")).toBe("alice/editor/projects/%2Fproject/");
	expect(url.searchParams.get("continuation-token")).toBe("opaque+/=");
	expect(url.searchParams.get("list-type")).toBe("2");
	expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
	expect(page.method).toBe("GET");
	const sibling = await Effect.runPromise(
		signer.signFx("alice-other", {
			action: "list",
			path: "editor/projects/%2Fproject/",
			continuationToken: "opaque+/=",
		}),
	);
	expect(new URL(sibling.url).searchParams.get("prefix")).toBe(
		"alice-other/editor/projects/%2Fproject/",
	);
	expect(new URL(sibling.url).searchParams.get("X-Amz-Signature")).not.toBe(
		url.searchParams.get("X-Amz-Signature"),
	);
});

it("retains encoded desktop filename stems as literal S3 keys and bounds complete keys in UTF8 bytes", async () => {
	const signer = await createSignerFn();
	const access = await Effect.runPromise(
		signer.signFx("alice", {
			action: "write",
			path: "editor/projects/%2E%2E/items/%2F.json",
			size: 3,
		}),
	);
	expect(new URL(access.url).pathname).toBe(
		"/account-data/alice/editor/projects/%252E%252E/items/%252F.json",
	);
	for (const path of [
		"x".repeat(1018),
		"é".repeat(509),
	])
		expect(
			(
				await Effect.runPromise(
					Effect.result(
						signer.signFx("alice", {
							action: "read",
							path,
						}),
					),
				)
			)._tag,
		).toBe("Success");
	for (const path of [
		"x".repeat(1019),
		"é".repeat(510),
	])
		expect(
			(
				await Effect.runPromise(
					Effect.result(
						signer.signFx("alice", {
							action: "read",
							path,
						}),
					),
				)
			)._tag,
		).toBe("Failure");
});

it("binds accepted upload size to the signature and rejects files above 32MiB", async () => {
	const signer = await createSignerFn();
	const access = await Effect.runPromise(
		signer.signFx("alice", {
			action: "write",
			path: "editor/projects/a/image/large.avif",
			size: 32 * 1024 * 1024,
		}),
	);
	expect(new URL(access.url).searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;host");
	expect(new URL(access.url).searchParams.get("X-Amz-Expires")).toBe("1800");
	expect(
		(
			await Effect.runPromise(
				Effect.result(
					signer.signFx("alice", {
						action: "write",
						path: "editor/projects/a/image/large.avif",
						size: 32 * 1024 * 1024 + 1,
					}),
				),
			)
		)._tag,
	).toBe("Failure");
});

it("reuses exact Game objects and project snapshots for an hour without binding prior byte lengths", async () => {
	const signer = await createSignerFn();
	for (const path of [
		"game/saves/%2Fgame/current.serasave",
		"game/saves/game/4-hour.serasave",
		"game/preferences/sound.music.json",
		"editor/projects/a/project.json",
		"editor/projects/%2E%2E/project.json",
	]) {
		const access = await Effect.runPromise(
			signer.signFx("alice", {
				action: "write",
				path,
				contentType: "application/octet-stream",
			}),
		);
		const url = new URL(access.url);
		expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
		expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
		const signedAt = url.searchParams.get("X-Amz-Date") ?? "";
		const instant = Date.parse(
			signedAt.replace(
				/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,
				"$1-$2-$3T$4:$5:$6Z",
			),
		);
		expect(access.expiresAt).toBe(instant / 1000 + 3600);
	}
	for (const path of [
		"game/saves/game/custom.serasave",
		"game/saves/game/current.serasave/extra",
		"game/preferences/custom.json",
		"game/incidents/other/save.serasave",
		"diagnostics/last-game.json",
		"diagnostics/support.md.4",
		"diagnostics/support.jsonl",
		"game/incidents/latest/save.serasave",
		"diagnostics/other.json",
		"diagnostics/support.md.5",
		"diagnostics/support.jsonl/extra",
		"editor/projects/game/current.serasave",
		"editor/projects/a/project.json/extra",
		"editor/projects/a/nested/project.json",
		"editor/projects/a/other.json",
		"editor/projects/project.json",
		"other/projects/a/project.json",
	]) {
		const access = await Effect.runPromise(
			signer.signFx("alice", {
				action: "write",
				path,
				size: 3,
			}),
		);
		expect(new URL(access.url).searchParams.get("X-Amz-Expires")).toBe("300");
		expect(new URL(access.url).searchParams.get("X-Amz-SignedHeaders")).toBe(
			"content-length;host",
		);
		expect(
			(
				await Effect.runPromise(
					Effect.result(
						signer.signFx("alice", {
							action: "write",
							path,
						}),
					),
				)
			)._tag,
		).toBe("Failure");
	}
});

it("binds project snapshots to account, method and Content-Type while inexact or nested lists stay short-lived", async () => {
	const signer = await createSignerFn();
	const path = "editor/projects/a/project.json";
	const signatures = new Set<string>();
	for (const action of [
		"read",
		"write",
		"stat",
		"remove",
	] as const) {
		const request =
			action === "write"
				? {
						action,
						path,
						contentType: "application/json",
					}
				: {
						action,
						path,
					};
		const alice = await Effect.runPromise(signer.signFx("alice", request));
		const bob = await Effect.runPromise(signer.signFx("bob", request));
		const url = new URL(alice.url);
		expect(url.pathname).toBe("/account-data/alice/editor/projects/a/project.json");
		expect(new URL(bob.url).pathname).toBe("/account-data/bob/editor/projects/a/project.json");
		expect(new URL(bob.url).searchParams.get("X-Amz-Signature")).not.toBe(
			url.searchParams.get("X-Amz-Signature"),
		);
		expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
		expect(alice.method).toBe(
			{
				read: "GET",
				write: "PUT",
				stat: "HEAD",
				remove: "DELETE",
			}[action],
		);
		if (action === "write")
			expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
		signatures.add(url.searchParams.get("X-Amz-Signature") ?? "");
	}
	expect(signatures.size).toBe(4);
	for (const prefix of [
		path,
		"editor/projects/a",
		"editor/projects/a/image/",
		"editor/projects/a/nested/project/",
		"editor/projects",
		"editor/projects-other/",
		"editor/",
	]) {
		const access = await Effect.runPromise(
			signer.signFx("alice", {
				action: "list",
				path: prefix,
			}),
		);
		expect(new URL(access.url).searchParams.get("X-Amz-Expires")).toBe("300");
	}
});

it("rejects paths and account identities that could escape or reinterpret the admitted directory", async () => {
	const signer = await createSignerFn();
	for (const path of [
		"../bob/game.json",
		"/bob/game.json",
		"game/../../bob/game.json",
		"game\\..\\bob",
		"game//save",
		"game/\u0000save",
		"game/./save",
		"",
		"game/",
	])
		expect(
			(
				await Effect.runPromise(
					Effect.result(
						signer.signFx("alice", {
							action: "write",
							size: 3,
							path,
						}),
					),
				)
			)._tag,
		).toBe("Failure");
	for (const userId of [
		"",
		"..",
		"alice/bob",
		"alice\\bob",
		"%2Fbob",
		"alice?x",
	])
		expect(
			(
				await Effect.runPromise(
					Effect.result(
						signer.signFx(userId, {
							action: "list",
							path: "",
						}),
					),
				)
			)._tag,
		).toBe("Failure");
	const unconfigured = await Effect.runPromise(createUserDataFileSignerFx(undefined));
	expect(
		(
			await Effect.runPromise(
				Effect.result(
					unconfigured.signFx("alice", {
						action: "list",
						path: "",
					}),
				),
			)
		)._tag,
	).toBe("Failure");
});
