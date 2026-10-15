import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createWebPreviewFx } from "~/web-preview/fx/createWebPreviewFx";

let root: string;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-web-preview-"));
	for (const target of [
		"site",
		"my",
		"game",
		"studio",
	]) {
		await mkdir(join(root, target));
		await writeFile(join(root, target, "index.html"), target);
		if (target !== "site")
			await writeFile(join(root, target, "_shell.html"), `${target}-shell`);
	}
});
afterEach(() =>
	rm(root, {
		recursive: true,
		force: true,
	}),
);

it("admits exact document hosts and keeps existing prerenders ahead of SPA fallback", async () => {
	const app = await Effect.runPromise(createWebPreviewFx(root));
	for (const [host, target] of [
		[
			"serakki",
			"site",
		],
		[
			"my.serakki",
			"my",
		],
		[
			"game.serakki",
			"game",
		],
		[
			"studio.serakki",
			"studio",
		],
	]) {
		const response = await app.request(`https://${host}.localhost:1355/?request=preview`);
		expect(await response.text()).toBe(target);
	}
	for (const host of [
		"api.serakki.localhost",
		"my.serakki.dev",
		"other.my.serakki.localhost",
	]) {
		expect((await app.request(`https://${host}/`)).status).toBe(404);
	}
	expect(await (await app.request("https://my.serakki.localhost/catalog/")).text()).toBe(
		"my-shell",
	);
	const proxied = await app.request("http://127.0.0.1:8080/", {
		headers: {
			"x-forwarded-host": "my.serakki.localhost:1355",
		},
	});
	expect(await proxied.text()).toBe("my");
});

it("serves canonical identity navigation without converting missing assets into successful HTML", async () => {
	const app = await Effect.runPromise(createWebPreviewFx(root));
	for (const path of [
		"/editor/world/editor/items/list/",
		"/editor/~%22item%5Cu002ejs%22/notes/",
	]) {
		expect(await (await app.request(`https://studio.serakki.localhost${path}`)).text()).toBe(
			"studio-shell",
		);
		expect((await app.request(`https://serakki.localhost/editor-demo${path}`)).status).toBe(
			404,
		);
	}
	for (const host of [
		"serakki",
		"my.serakki",
		"game.serakki",
		"studio.serakki",
	]) {
		for (const path of [
			"/assets/missing.js",
			"/assets/missing.css",
			"/resources/missing.avif",
			"/resources/missing.ogg",
			"/editor-demo/editor/missing.js",
		]) {
			expect((await app.request(`https://${host}.localhost${path}`)).status).toBe(404);
		}
	}
	expect((await app.request("https://serakki.localhost/missing-document/")).status).toBe(404);
});

it("serves prerendered directories and local Pack bytes with their actual media types", async () => {
	await mkdir(join(root, "site/license"));
	await writeFile(join(root, "site/license/index.html"), "license");
	await mkdir(join(root, "site/__packs/project"), {
		recursive: true,
	});
	await writeFile(join(root, "site/__packs/project/pack.json"), '{"projectId":"project"}');
	await writeFile(
		join(root, "site/__packs/project/art.avif"),
		new Uint8Array([
			0,
			1,
			255,
		]),
	);
	const app = await Effect.runPromise(createWebPreviewFx(root));
	expect(await (await app.request("https://serakki.localhost/license/")).text()).toBe("license");
	const manifest = await app.request("https://serakki.localhost/__packs/project/pack.json");
	expect(manifest.headers.get("content-type")).toContain("application/json");
	expect(await manifest.json()).toEqual({
		projectId: "project",
	});
	const artwork = await app.request("https://serakki.localhost/__packs/project/art.avif");
	expect(artwork.headers.get("content-type")).toBe("image/avif");
	expect(new Uint8Array(await artwork.arrayBuffer())).toEqual(
		new Uint8Array([
			0,
			1,
			255,
		]),
	);
	expect(
		(await app.request("https://my.serakki.localhost/__packs/project/art.avif")).status,
	).toBe(404);
});
