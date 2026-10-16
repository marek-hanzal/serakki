import { GetObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { afterEach, expect, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import { createFixtureFn, packFn } from "./readPackCatalogFx.test/fixture";

const sourceFn = (endpoint: string, url = "https://public.example.test") => ({
	url,
	endpoint,
	region: "de",
	bucket: "bucket",
	key: "fixture-readonly-password",
});
const metadata = JSON.stringify({
	serakki: SerakkiAppVersion,
	channel: "public",
});

afterEach(() => {
	vi.restoreAllMocks();
});

it.effect(
	"caches complete paginated membership for one hour while metadata and known manifests stay fresh",
	() =>
		Effect.gen(function* () {
			const fixture = yield* Effect.acquireRelease(Effect.promise(createFixtureFn), (value) =>
				Effect.promise(value.closeFn),
			);
			fixture.files.set("catalog.json", metadata);
			fixture.files.set("first/pack.json", JSON.stringify(packFn("first")));
			fixture.files.set("second/pack.json", JSON.stringify(packFn("second")));
			const catalog = yield* createStoragePackCatalogFx([
				sourceFn(fixture.endpoint),
			]);
			const first = yield* catalog.readFx("https://public.example.test");
			expect(first.games.map(({ projectId }) => projectId)).toEqual([
				"first",
				"second",
			]);
			expect(
				fixture.requests.filter((request) => request.includes("list-type=2")),
			).toHaveLength(2);
			fixture.files.set("first/pack.json", JSON.stringify(packFn("first", "Updated")));
			fixture.files.set("new/pack.json", JSON.stringify(packFn("new")));
			fixture.files.set(
				"catalog.json",
				JSON.stringify({
					serakki: SerakkiAppVersion,
					channel: "community",
				}),
			);
			const updated = yield* catalog.readFx(first.url);
			expect(updated.channel).toBe("community");
			expect(updated.games.find(({ projectId }) => projectId === "first")).toMatchObject({
				title: "Updated",
			});
			expect(updated.games.find(({ projectId }) => projectId === "first")?.hash).not.toBe(
				first.games[0]?.hash,
			);
			expect(updated.games.map(({ projectId }) => projectId).sort()).toEqual([
				"first",
				"second",
			]);
			expect((yield* catalog.readProjectFx(first.url, "new"))?.pack.projectId).toBe("new");
			fixture.files.delete("first/pack.json");
			fixture.files.delete("second/pack.json");
			yield* TestClock.adjust(3_599_999);
			expect((yield* catalog.readFx(first.url)).games).toEqual([]);
			expect(
				fixture.requests.filter((request) => request.includes("list-type=2")),
			).toHaveLength(2);
			yield* TestClock.adjust(1);
			expect(
				(yield* catalog.readFx(first.url)).games.map(({ projectId }) => projectId),
			).toEqual([
				"new",
			]);
			expect(
				fixture.requests.filter((request) => request.includes("list-type=2")),
			).toHaveLength(3);
		}).pipe(Effect.scoped),
);

it.effect(
	"never caches an earlier page when a later listing page fails, and retries the complete listing next read",
	() =>
		Effect.gen(function* () {
			const failure = new Error("fixture-page-two-failure");
			const tokens: (string | undefined)[] = [];
			const objects: string[] = [];
			let recovered = false;
			vi.spyOn(S3Client.prototype, "send").mockImplementation(async (command: unknown) => {
				if (command instanceof ListObjectsV2Command) {
					tokens.push(command.input.ContinuationToken);
					if (command.input.ContinuationToken !== undefined) throw failure;
					return recovered
						? {
								CommonPrefixes: [
									{
										Prefix: "fresh/",
									},
								],
							}
						: {
								CommonPrefixes: [
									{
										Prefix: "partial/",
									},
								],
								NextContinuationToken: "next",
							};
				}
				if (command instanceof GetObjectCommand) {
					const key = command.input.Key ?? "";
					objects.push(key);
					return {
						Body: {
							transformToWebStream: () =>
								new Blob([
									key === "catalog.json"
										? metadata
										: JSON.stringify(packFn("fresh")),
								]).stream(),
						},
					};
				}
				throw new Error("Unexpected fixture command.");
			});
			const catalog = yield* createStoragePackCatalogFx([
				sourceFn("https://storage.example.test"),
			]);
			const rejected = yield* catalog
				.readFx("https://public.example.test")
				.pipe(Effect.result);
			expect(rejected).toMatchObject({
				_tag: "Failure",
				failure: {
					cause: {
						cause: failure,
					},
				},
			});
			recovered = true;
			expect(
				(yield* catalog.readFx("https://public.example.test")).games.map(
					({ projectId }) => projectId,
				),
			).toEqual([
				"fresh",
			]);
			expect(tokens).toEqual([
				undefined,
				"next",
				undefined,
			]);
			expect(objects).toEqual([
				"catalog.json",
				"catalog.json",
				"fresh/pack.json",
			]);
		}).pipe(Effect.scoped),
);

it.effect(
	"keeps separate listing snapshots for configured clients even when their bucket names match",
	() =>
		Effect.gen(function* () {
			const publicSource = yield* Effect.acquireRelease(
				Effect.promise(createFixtureFn),
				(value) => Effect.promise(value.closeFn),
			);
			const premium = yield* Effect.acquireRelease(Effect.promise(createFixtureFn), (value) =>
				Effect.promise(value.closeFn),
			);
			publicSource.files.set("catalog.json", metadata);
			premium.files.set("catalog.json", metadata);
			publicSource.files.set("public/pack.json", JSON.stringify(packFn("public")));
			premium.files.set("premium/pack.json", JSON.stringify(packFn("premium")));
			const catalog = yield* createStoragePackCatalogFx([
				sourceFn(publicSource.endpoint),
				sourceFn(premium.endpoint, "https://premium.example.test"),
			]);
			for (let read = 0; read < 2; read++) {
				expect(
					(yield* catalog.readFx("https://public.example.test")).games[0]?.projectId,
				).toBe("public");
				expect(
					(yield* catalog.readFx("https://premium.example.test")).games[0]?.projectId,
				).toBe("premium");
			}
			expect(
				publicSource.requests.filter((request) => request.includes("list-type=2")),
			).toHaveLength(1);
			expect(
				premium.requests.filter((request) => request.includes("list-type=2")),
			).toHaveLength(1);
		}).pipe(Effect.scoped),
);
