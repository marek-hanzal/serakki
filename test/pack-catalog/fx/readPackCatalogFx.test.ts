import { afterEach, beforeEach, expect, it } from "vitest";
import { Effect, Exit, Result, Scope } from "effect";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import { createFixtureFn, packFn } from "./readPackCatalogFx.test/fixture";

let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
let scope: Scope.Closeable;
beforeEach(() => {
	scope = Effect.runSync(Scope.make());
});
afterEach(async () => {
	await Effect.runPromise(Scope.close(scope, Exit.void));
	await fixture?.closeFn();
	fixture = undefined;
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
	]).pipe(Effect.provideService(Scope.Scope, scope));

it("excludes reserved website and cover namespaces from game discovery", async () => {
	fixture = await createFixtureFn();
	const id = "Project %A";
	const stem = encodeGameProjectFileStemFn(id);
	const pack = packFn(id, "First");
	pack.config.translations = {
		cs: [
			{
				target: {
					type: "game",
					field: "title",
				},
				value: "First",
				translation: "První",
			},
		],
		"zh-Hans": [
			{
				target: {
					type: "game",
					field: "title",
				},
				value: "Previous title",
				translation: "旧标题",
			},
		],
	};
	const body = JSON.stringify(pack);
	fixture.files.set(
		"catalog.json",
		JSON.stringify({
			serakki: SerakkiAppVersion,
			channel: "premium",
		}),
	);
	fixture.files.set(`${stem}/pack.json`, body);
	fixture.files.set("catalog/a.avif", "public cover");
	fixture.files.set("site/landing/pack.json", "landing without a root game manifest");
	const catalog = await Effect.runPromise(catalogFx(fixture.endpoint));
	const first = await Effect.runPromise(catalog.readFx("https://public.example.test"));
	expect(first.games.map(({ projectId }) => projectId)).toEqual([
		id,
	]);
	expect(first.games[0]).toMatchObject({
		title: "First",
		titleTranslations: {
			cs: "První",
		},
	});
	expect(first.games[0]).not.toHaveProperty("config");
	expect(
		fixture.requests.some(
			(request) => request.includes("/site/landing/") || request.endsWith(".avif"),
		),
	).toBe(false);
});

it("rejects foreign CDN roots before storage I/O, refuses identity mismatches and does not treat denied storage as an empty catalog", async () => {
	fixture = await createFixtureFn();
	const catalog = await Effect.runPromise(catalogFx(fixture.endpoint));
	for (const url of [
		"https://foreign.test",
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
	fixture.files.set("wrong/pack.json", JSON.stringify(packFn("wrong")));
	fixture.denied.add("wrong/pack.json");
	await expect(Effect.runPromise(catalog.readFx("https://public.example.test"))).rejects.toThrow(
		"Could not read",
	);
});

it("rejects incompatible channel and pack writer majors at the trusted storage boundary", async () => {
	fixture = await createFixtureFn();
	const catalog = await Effect.runPromise(catalogFx(fixture.endpoint));
	fixture.files.set(
		"catalog.json",
		JSON.stringify({
			serakki: "999.0.0",
			channel: "public",
		}),
	);
	await expect(Effect.runPromise(catalog.readFx("https://public.example.test"))).rejects.toThrow(
		"Could not read",
	);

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
