import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import type { Plugin } from "vite";
import { z } from "zod";
import { encodeGameProjectFileStemFn } from "../../../../src/game-config-source/fn/encodeGameProjectFileStemFn.ts";
import { IdSchema } from "../../../../src/game-value/schema/IdSchema.ts";

const moduleId = "virtual:registration-artwork";
const resolvedId = `\0${moduleId}`;
const preparedRoot = fileURLToPath(
	new URL("../../../../.out/website-playground/", import.meta.url),
);

// This partial reader keeps My independent of the landing's runtime metadata schema.
const ArtworkPublicationSchema = z.looseObject({
	images: z.record(z.string(), IdSchema),
	resources: z.record(IdSchema, z.url()),
});

const buildRoot = fileURLToPath(new URL("../../../../game/serakki-web/build/", import.meta.url));

const roles = {
	portal: "world-homeland-portal",
	companion: "world-beagle",
	kit: "world-packed-tent",
	lantern: "world-lantern",
};

/** Bundle selected exact Build bodies; My never imports the site's application or ships its game. */
export const registrationArtworkPlugin: Plugin = {
	name: "serakki:registration-artwork",
	resolveId(id) {
		return id === moduleId ? resolvedId : undefined;
	},
	async load(id) {
		if (id !== resolvedId) return;
		const metadataPath = join(preparedRoot, "data.json");
		this.addWatchFile(metadataPath);
		const publication = ArtworkPublicationSchema.parse(
			JSON.parse(await readFile(metadataPath, "utf8")),
		);
		return Object.entries(roles)
			.map(([name, role]) => {
				const uid = publication.images[role];
				if (uid === undefined || !Object.hasOwn(publication.resources, uid))
					throw new Error(`Missing registration artwork: ${role}.`);
				const path = join(buildRoot, `${encodeGameProjectFileStemFn(uid)}.avif`);
				return `export { default as ${name} } from ${JSON.stringify(`${path}?url`)};`;
			})
			.join("\n");
	},
};
