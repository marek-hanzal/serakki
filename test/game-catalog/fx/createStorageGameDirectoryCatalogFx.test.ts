import { createHash, createHmac } from "node:crypto";
import { Effect, Exit, Scope } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import { createStorageGameDirectoryCatalogFx } from "~/game-catalog/fx/createStorageGameDirectoryCatalogFx";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import * as GamePackAdmission from "~/game-pack/fx/admitGamePackFx";
import { createFixtureFn, packFn } from "~test/pack-catalog/fx/readPackCatalogFx.test/fixture";

const readEntitlementsFx = Effect.succeed(
	[
		"serakki",
		"serapack-actual",
		"serapack-catalog",
		"serapack-same",
		"serapack-game",
		"serapack-paid",
		"serapack-free",
		"serapack-Game / % A\0\ud800",
	].map((feature) => ({
		product: "prod_fixture",
		code: "fixture",
		feature,
	})),
);

const fixtures: Awaited<ReturnType<typeof createFixtureFn>>[] = [];
let scope: Scope.Closeable;
beforeEach(() => {
	scope = Effect.runSync(Scope.make());
});
afterEach(async () => {
	await Effect.runPromise(Scope.close(scope, Exit.void));
	await Promise.all(fixtures.splice(0).map((fixture) => fixture.closeFn()));
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const sourceFn = (endpoint: string, url = "https://premium.example.test") => ({
	url,
	endpoint,
	region: "de",
	bucket: "bucket",
	key: "fixture-readonly-password",
});

it("loads current Premium packs through private S3 without CDN fetch, retaining exact identities, actual byte hashes and project-contained resources", async () => {
	const fixture = await createFixtureFn();
	fixtures.push(fixture);
	fixture.files.set(
		"catalog.json",
		JSON.stringify({
			serakki: SerakkiAppVersion,
			channel: "premium",
		}),
	);
	const id = "Game / % A\0\ud800";
	const stem = encodeGameProjectFileStemFn(id);
	const pack = packFn(id);
	const body = JSON.stringify(pack);
	fixture.files.set(`${stem}/pack.json`, body);
	const fetchFn = vi.fn(() => {
		throw new Error("Protected CDN cannot be fetched anonymously.");
	});
	vi.stubGlobal("fetch", fetchFn);
	const storage = await Effect.runPromise(
		createStoragePackCatalogFx([
			sourceFn(fixture.endpoint),
		]).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const games = await Effect.runPromise(
		createStorageGameDirectoryCatalogFx({
			miniGame: {
				source: storage.sources[0] ?? "https://empty.test",
				projectId: "serakki-mini",
			},
			readEntitlementsFx: readEntitlementsFx,
			storage,
			premium: {
				origin: "https://premium.example.test",
				key: "fixture-cdn-key",
			},
		}),
	);
	const first = await Effect.runPromise(games.listFx);
	expect(first).toHaveLength(1);
	expect(first[0]).toMatchObject({
		packageId: id,
		contentHash: createHash("sha256").update(body).digest("hex"),
	});
	expect(first[0]).not.toHaveProperty("isDefault");
	const installed = (await Effect.runPromise(games.readFx(id)))[0];
	expect(installed).toMatchObject({
		...first[0],
		config: pack.config,
	});
	const mediaUrl = new URL(installed!.resourceAccess!.baseUrl);
	const prefix = `/${encodeURIComponent(stem)}/`;
	const parameters = new URLSearchParams(mediaUrl.pathname.split("/")[1]);
	const expiresAt = Number(parameters.get("expires"));
	expect(parameters.get("token_path")).toBe(prefix);
	expect(expiresAt).toBeGreaterThan(Math.floor(Date.now() / 1000) + 3590);
	expect(expiresAt).toBeLessThanOrEqual(Math.floor(Date.now() / 1000) + 3600);
	expect(parameters.get("bcdn_token")).toBe(
		`HS256-${createHmac("sha256", "fixture-cdn-key")
			.update(`${prefix}${expiresAt}token_path=${prefix}`)
			.digest("base64url")}`,
	);
	expect(mediaUrl.pathname.endsWith(prefix)).toBe(true);
	expect(installed?.resources[0]?.url).toBe(
		`https://premium.example.test${prefix}assets/${"a".repeat(64)}.avif`,
	);
	expect(installed?.filename).toBe(`https://premium.example.test${prefix}pack.json`);
	expect(installed?.resources).toHaveLength(1);
	expect(installed?.resources?.[0]).toMatchObject({
		uid: "hero",
		type: "image",
	});
	expect(fetchFn).not.toHaveBeenCalled();
	fixture.files.set(
		`${stem}/pack.json`,
		JSON.stringify({
			...pack,
			projectRevision: 2,
		}),
	);
	const next = (await Effect.runPromise(games.readFx(id)))[0];
	expect(next?.projectRevision).toBe(2);
	expect(next?.contentHash).not.toBe(first[0]?.contentHash);
	fixture.files.delete(`${stem}/pack.json`);
	expect(await Effect.runPromise(games.listFx)).toEqual([]);
	expect(await Effect.runPromise(games.readFx(id))).toEqual([]);
});

it("rejects ambiguous project identities across trusted sources instead of selecting whichever source was scanned first", async () => {
	const premium = await createFixtureFn();
	const publicSource = await createFixtureFn();
	fixtures.push(premium, publicSource);
	for (const fixture of fixtures) {
		fixture.files.set(
			"catalog.json",
			JSON.stringify({
				serakki: SerakkiAppVersion,
				channel: "public",
			}),
		);
		fixture.files.set("same/pack.json", JSON.stringify(packFn("same")));
	}
	const storage = await Effect.runPromise(
		createStoragePackCatalogFx([
			sourceFn(premium.endpoint),
			sourceFn(publicSource.endpoint, "https://public.example.test"),
		]).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const games = await Effect.runPromise(
		createStorageGameDirectoryCatalogFx({
			miniGame: {
				source: storage.sources[0] ?? "https://empty.test",
				projectId: "serakki-mini",
			},
			readEntitlementsFx: readEntitlementsFx,
			storage,
		}),
	);
	await expect(Effect.runPromise(games.listFx)).rejects.toThrow(
		"unique across configured sources",
	);
	await expect(Effect.runPromise(games.readFx("same"))).rejects.toThrow(
		"unique across configured sources",
	);
});

it("rejects incompatible writers and another project's manifest without repeating publication validation", async () => {
	const fixture = await createFixtureFn();
	fixtures.push(fixture);
	fixture.files.set(
		"catalog.json",
		JSON.stringify({
			serakki: SerakkiAppVersion,
			channel: "public",
		}),
	);
	const storage = await Effect.runPromise(
		createStoragePackCatalogFx([
			sourceFn(fixture.endpoint),
		]).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const games = await Effect.runPromise(
		createStorageGameDirectoryCatalogFx({
			miniGame: {
				source: storage.sources[0] ?? "https://empty.test",
				projectId: "serakki-mini",
			},
			readEntitlementsFx: readEntitlementsFx,
			storage,
		}),
	);
	const pack = packFn("actual");
	const parseFn = vi.spyOn(GamePackSchema, "parse");
	const admitFx = vi.spyOn(GamePackAdmission, "admitGamePackFx");
	fixture.files.set("actual/pack.json", JSON.stringify(pack));
	expect((await Effect.runPromise(games.readFx("actual")))[0]?.packageId).toBe("actual");
	expect(parseFn).not.toHaveBeenCalled();
	expect(admitFx).not.toHaveBeenCalled();
	for (const invalid of [
		{
			...pack,
			serakki: "999.0.0",
		},
		{
			...pack,
			projectId: "foreign",
		},
	]) {
		fixture.files.set("actual/pack.json", JSON.stringify(invalid));
		await expect(Effect.runPromise(games.readFx("actual"))).rejects.toThrow("Could not read");
	}
	fixture.files.set("actual/pack.json", JSON.stringify(pack));
	fixture.denied.add("actual/pack.json");
	await expect(Effect.runPromise(games.readFx("actual"))).rejects.toThrow("Could not read");
});

it("loads only the requested canonical manifest in trusted sources even when an unrelated Community pack and channel metadata are corrupt", async () => {
	const premium = await createFixtureFn();
	const community = await createFixtureFn();
	fixtures.push(premium, community);
	premium.files.set("actual/pack.json", JSON.stringify(packFn("actual")));
	community.files.set("broken/pack.json", "corrupt unrelated manifest");
	community.files.set("catalog.json", "corrupt unrelated discovery metadata");
	const storage = await Effect.runPromise(
		createStoragePackCatalogFx([
			sourceFn(premium.endpoint),
			sourceFn(community.endpoint, "https://community.example.test"),
		]).pipe(Effect.provideService(Scope.Scope, scope)),
	);
	const games = await Effect.runPromise(
		createStorageGameDirectoryCatalogFx({
			miniGame: {
				source: storage.sources[0] ?? "https://empty.test",
				projectId: "serakki-mini",
			},
			readEntitlementsFx: readEntitlementsFx,
			storage,
		}),
	);
	expect((await Effect.runPromise(games.readFx("actual")))[0]?.packageId).toBe("actual");
	expect(
		premium.requests.map((request) => new URL(request, "http://storage.test").pathname),
	).toEqual([
		"/bucket/actual/pack.json",
	]);
	expect(
		community.requests.map((request) => new URL(request, "http://storage.test").pathname),
	).toEqual([
		"/bucket/actual/pack.json",
	]);
	await expect(Effect.runPromise(games.readFx("catalog"))).rejects.toThrow("Could not read");
	expect(premium.requests).toHaveLength(1);
	expect(community.requests).toHaveLength(1);
});
