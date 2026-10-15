import { createHash } from "node:crypto";
import { afterEach, expect, it } from "vitest";
import { Effect, Result } from "effect";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import { createFixtureFn } from "./readPackCatalogFx.test/fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
});

const packFn = (id: string, title = id) => ({
	projectId: id,
	version: "1.0",
	serakki: SerakkiAppVersion,
	projectRevision: 1,
	config: GameConfigSchema.parse({
		meta: {
			id,
			title,
			runtime: "mini",
			board: {
				width: 1,
				height: 1,
			},
		},
		items: {},
		resources: {
			hero: "hero",
		},
		templates: [],
		start: {
			currentSpace: 0,
			spaces: [],
		},
	}),
	resources: [
		{
			uid: "hero",
			type: "image",
			title: "Hero",
			size: 1,
			version: "a".repeat(64),
			url: "https://cdn.test/media/hero.avif",
		},
	],
});

const catalogFx = (endpoint: string) =>
	createStoragePackCatalogFx([
		{
			url: "https://public.example.test",
			endpoint,
			region: "de",
			bucket: "bucket",
			key: "fixture-readonly-password",
		},
	]);

it("discovers current manifests through real paginated S3 listing, takes channel from metadata, and observes folder additions/deletions without an index", async () => {
	fixture = await createFixtureFn();
	const id = "Project %A";
	const stem = encodeGameProjectFileStemFn(id);
	const body = JSON.stringify(packFn(id, "First"));
	const hash = createHash("sha256").update(body).digest("hex");
	fixture.files.set(
		"catalog.json",
		JSON.stringify({
			serakki: SerakkiAppVersion,
			channel: "premium",
		}),
	);
	fixture.files.set(`${stem}/pack.json`, body);
	fixture.files.set(`${stem}/releases/${hash}/pack.json`, body);
	fixture.files.set("catalog/a.avif", "public cover");
	fixture.files.set("landing/releases/old/pack.json", "no current game");
	fixture.files.set("publication-receipts/a.json", "not a game");
	const catalog = await Effect.runPromise(catalogFx(fixture.endpoint));
	const first = await Effect.runPromise(catalog.readFx("https://public.example.test"));
	expect(first.channel).toBe("premium");
	expect(first.games).toHaveLength(1);
	expect(first.games[0]).toMatchObject({
		projectId: id,
		title: "First",
		hash,
		packUrl: `https://public.example.test/${encodeURIComponent(stem)}/releases/${hash}/pack.json`,
		coverUrl: `https://public.example.test/catalog/${"a".repeat(64)}.avif`,
	});
	expect(fixture.requests.some((request) => request.includes("continuation-token="))).toBe(true);
	expect(
		fixture.requests.some(
			(request) => request.includes("/releases/") || request.endsWith(".avif"),
		),
	).toBe(false);
	fixture.files.set("new/pack.json", JSON.stringify(packFn("new", "Added live")));
	expect(
		(await Effect.runPromise(catalog.readFx(first.url))).games.map((game) => game.projectId),
	).toEqual([
		"new",
		id,
	]);
	fixture.files.delete(`${stem}/pack.json`);
	expect(
		(await Effect.runPromise(catalog.readFx(first.url))).games.map((game) => game.projectId),
	).toEqual([
		"new",
	]);
});

it("rejects foreign CDN roots before storage I/O, refuses identity mismatches and does not treat denied storage as an empty catalog", async () => {
	fixture = await createFixtureFn();
	const catalog = await Effect.runPromise(catalogFx(fixture.endpoint));
	for (const url of [
		"https://foreign.test",
		"https://public.example.test/other",
		"https://public.example.test?query=1",
	]) {
		const result = await Effect.runPromise(catalog.readFx(url).pipe(Effect.result));
		expect(Result.isFailure(result) && result.failure.reason).toBe("source");
	}
	expect(fixture.requests).toEqual([]);
	fixture.files.set(
		"catalog.json",
		JSON.stringify({
			serakki: SerakkiAppVersion,
			channel: "community",
		}),
	);
	fixture.files.set("wrong/pack.json", JSON.stringify(packFn("actual")));
	await expect(Effect.runPromise(catalog.readFx("https://public.example.test"))).rejects.toThrow(
		"Could not read",
	);
	fixture.files.delete("wrong/pack.json");
	fixture.files.set("actual/pack.json", JSON.stringify(packFn("actual")));
	fixture.denied.add("actual/pack.json");
	await expect(Effect.runPromise(catalog.readFx("https://public.example.test"))).rejects.toThrow(
		"Could not read",
	);
});

it("admits only current channel metadata and structurally valid manifests with compatible writer major", async () => {
	fixture = await createFixtureFn();
	const catalog = await Effect.runPromise(catalogFx(fixture.endpoint));
	for (const metadata of [
		{
			serakki: SerakkiAppVersion,
			channel: "public",
			games: [],
		},
		{
			serakki: "999.0.0",
			channel: "public",
		},
	]) {
		fixture.files.set("catalog.json", JSON.stringify(metadata));
		await expect(
			Effect.runPromise(catalog.readFx("https://public.example.test")),
		).rejects.toThrow("Could not read");
	}
	fixture.files.set(
		"catalog.json",
		JSON.stringify({
			serakki: SerakkiAppVersion,
			channel: "public",
		}),
	);
	fixture.files.set(
		"actual/pack.json",
		JSON.stringify({
			...packFn("actual"),
			serakki: "999.0.0",
		}),
	);
	await expect(Effect.runPromise(catalog.readFx("https://public.example.test"))).rejects.toThrow(
		"Could not read",
	);
});
