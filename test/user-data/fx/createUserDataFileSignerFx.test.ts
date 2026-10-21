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

it("binds exact account and read/write operations with opaque listing pagination", async () => {
	const signer = await createSignerFn();
	const signatures = new Set<string>();
	for (const action of [
		"read",
		"write",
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
		expect(access.prefix).toBe("alice/");
		expect(access.method).toBe(
			{
				read: "GET",
				write: "PUT",
			}[action],
		);
		expect(access.url).not.toContain("server-only-secret");
		signatures.add(url.searchParams.get("X-Amz-Signature") ?? "");
	}
	expect(signatures.size).toBe(2);
	const page = await Effect.runPromise(
		signer.signFx("alice", {
			action: "list",
			path: "studio/projects/%2Fproject/",
			continuationToken: "opaque+/=",
		}),
	);
	const url = new URL(page.url);
	expect(url.searchParams.get("prefix")).toBe("alice/studio/projects/%2Fproject/");
	expect(url.searchParams.get("continuation-token")).toBe("opaque+/=");
	const sibling = await Effect.runPromise(
		signer.signFx("alice-other", {
			action: "list",
			path: "studio/projects/%2Fproject/",
			continuationToken: "opaque+/=",
		}),
	);
	expect(new URL(sibling.url).searchParams.get("prefix")).toBe(
		"alice-other/studio/projects/%2Fproject/",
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
			path: "studio/projects/%2E%2E/items/%2F.json",
			size: 3,
		}),
	);
	expect(new URL(access.url).pathname).toBe(
		"/account-data/alice/studio/projects/%252E%252E/items/%252F.json",
	);
	for (const path of [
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

it("binds the accepted upload byte length into the signed operation", async () => {
	const signer = await createSignerFn();
	const access = await Effect.runPromise(
		signer.signFx("alice", {
			action: "write",
			path: "studio/projects/a/image/large.avif",
			size: 32 * 1024 * 1024,
		}),
	);
	expect(new URL(access.url).searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;host");
});

it("reuses exact Game objects and project snapshots without binding prior byte lengths", async () => {
	const signer = await createSignerFn();
	for (const path of [
		"game/saves/%2Fgame/current.serasave",
		"game/preferences.json",
		"studio/projects/a/project.json",
	]) {
		const access = await Effect.runPromise(
			signer.signFx("alice", {
				action: "write",
				path,
				contentType: "application/octet-stream",
			}),
		);
		const url = new URL(access.url);
		expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
		const signedAt = url.searchParams.get("X-Amz-Date") ?? "";
		const instant = Date.parse(
			signedAt.replace(
				/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,
				"$1-$2-$3T$4:$5:$6Z",
			),
		);
		expect(access.expiresAt).toBe(
			instant / 1000 + Number(url.searchParams.get("X-Amz-Expires")),
		);
	}
	for (const path of [
		"game/saves/game/custom.serasave",
		"studio/projects/a/other.json",
	]) {
		const access = await Effect.runPromise(
			signer.signFx("alice", {
				action: "write",
				path,
				size: 3,
			}),
		);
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

it("rejects paths and account identities that could escape or reinterpret the admitted directory", async () => {
	const signer = await createSignerFn();
	for (const path of [
		"../bob/game.json",
		"game\\..\\bob",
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
		"alice/bob",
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
});
