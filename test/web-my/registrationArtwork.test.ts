import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "vite";
import { expect, it, vi } from "vitest";
import { registrationArtworkPlugin } from "../../src/application-build/plugin/registrationArtworkPlugin";
import { WebsiteImagesSchema } from "../../src/site-playground/schema/WebsiteImagesSchema";
import { WebsitePlaygroundSchema } from "../../src/site-playground/schema/WebsitePlaygroundSchema";

vi.mock("node:fs/promises", () => ({
	readFile: vi.fn(),
}));

it("bundles exact native artwork UIDs from the compact landing metadata", async () => {
	const metadata = WebsitePlaygroundSchema.parse({
		projectId: "website-fixture",
		packUrl: "https://public.example.test/site/website-fixture/pack.json",
		packHash: "a".repeat(64),
		images: {
			...Object.fromEntries(
				WebsiteImagesSchema.keyType.options.map((role) => [
					role,
					"Portal/A",
				]),
			),
			"world-beagle": "companion",
			"world-packed-tent": "kit",
			"world-lantern": "lantern",
		},
		resources: Object.fromEntries(
			[
				"Portal/A",
				"companion",
				"kit",
				"lantern",
			].map((uid) => [
				uid,
				`https://public.example.test/site/website-fixture/assets/${"b".repeat(64)}.avif`,
			]),
		),
		boards: {},
		discoveries: {},
	});
	vi.mocked(readFile).mockResolvedValue(JSON.stringify(metadata));
	const sources = new Map<string, string>();
	const fixture: Plugin = {
		name: "registration-artwork-fixture",
		enforce: "pre",
		resolveId(id) {
			if (id === "virtual:registration-fixture") return id;
			if (id.endsWith(".avif?url")) {
				const resolved = `\0fixture-artwork/${sources.size}`;
				sources.set(resolved, id);
				return resolved;
			}
		},
		load(id) {
			if (id === "virtual:registration-fixture")
				return 'import {portal, companion, kit, lantern} from "virtual:registration-artwork"; console.log(portal, companion, kit, lantern);';
			const source = sources.get(id);
			if (source !== undefined) return `export default ${JSON.stringify(source)};`;
		},
	};
	await build({
		configFile: false,
		envFile: false,
		publicDir: false,
		logLevel: "silent",
		plugins: [
			fixture,
			registrationArtworkPlugin,
		],
		build: {
			write: false,
			rolldownOptions: {
				input: "virtual:registration-fixture",
			},
		},
	});
	const root = fileURLToPath(new URL("../../game/serakki-web/build/", import.meta.url));
	expect(
		[
			...sources.values(),
		].sort(),
	).toEqual(
		[
			"%50ortal%2F%41",
			"companion",
			"kit",
			"lantern",
		]
			.map((stem) => `${root}${stem}.avif?url`)
			.sort(),
	);
});
