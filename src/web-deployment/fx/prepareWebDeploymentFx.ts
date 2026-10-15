import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep, extname } from "node:path";
import { Effect } from "effect";
import { z } from "zod";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { PackChannelSchema } from "~/pack-catalog/schema/PackChannelSchema";
import { WebDeploymentError } from "../error/WebDeploymentError";
import { WebDeploymentSchema } from "../schema/WebDeploymentSchema";

const contentTypes: Readonly<Record<string, string>> = {
	".html": "text/html",
	".js": "text/javascript",
	".mjs": "text/javascript",
	".css": "text/css",
	".json": "application/json",
	".map": "application/json",
	".avif": "image/avif",
	".ogg": "audio/ogg",
	".png": "image/png",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".svg": "image/svg+xml",
	".webp": "image/webp",
	".ico": "image/x-icon",
	".woff": "font/woff",
	".woff2": "font/woff2",
	".txt": "text/plain",
	".md": "text/markdown",
	".xml": "application/xml",
};

const targets = [
	"site",
	"cdn",
	"public",
	"premium",
	"community",
] as const;
const channels = [
	"public",
	"premium",
	"community",
] as const;
const receiptSchema = z.strictObject({
	hash: z.string().regex(/^[a-f0-9]{64}$/),
});

const readJsonFx = <A>(source: string, schema: z.ZodType<A>) =>
	Effect.gen(function* () {
		const text = yield* Effect.tryPromise({
			try: () => readFile(source, "utf8"),
			catch: () =>
				new WebDeploymentError({
					message: `Cannot read deployment artifact: ${source}`,
				}),
		});
		return yield* Effect.try({
			try: () => schema.parse(JSON.parse(text)),
			catch: () =>
				new WebDeploymentError({
					message: `Invalid deployment artifact: ${source}`,
				}),
		});
	});

const hashFileFx = (source: string) =>
	Effect.tryPromise({
		try: async (signal) => {
			const stat = await lstat(source);
			if (!stat.isFile()) throw new Error("Expected regular file");
			const hash = createHash("sha256");
			let size = 0;
			for await (const chunk of createReadStream(source, {
				signal,
			})) {
				hash.update(chunk);
				size += chunk.length;
			}
			if (size !== stat.size) throw new Error("Changed file");
			return {
				sha256: hash.digest("hex"),
				size,
			};
		},
		catch: () =>
			new WebDeploymentError({
				message: `Cannot hash a stable regular deployment file: ${source}`,
			}),
	});

const readInventoryFx = Effect.fn("readInventoryFx")(function* (outputDirectory: string) {
	const files: WebDeploymentSchema.Type["files"] = {
		site: {},
		cdn: {},
		public: {},
		premium: {},
		community: {},
	};
	const sizes = new Map<string, number>();
	for (const target of targets) {
		const directory = join(outputDirectory, target);
		const pending = [
			directory,
		];
		while (pending.length > 0) {
			const next = pending.pop();
			if (next === undefined) break;
			const entries = yield* Effect.tryPromise({
				try: () =>
					readdir(next, {
						withFileTypes: true,
					}),
				catch: () =>
					new WebDeploymentError({
						message: `Cannot read ${target} deployment directory.`,
					}),
			});
			for (const entry of entries.sort((left, right) =>
				left.name.localeCompare(right.name),
			)) {
				const source = join(next, entry.name);
				if (entry.isDirectory()) {
					pending.push(source);
					continue;
				}
				const hashed = yield* hashFileFx(source);
				const key = relative(directory, source).split(sep).join("/");
				files[target][key] = {
					source,
					sha256: hashed.sha256,
					content_type: contentTypes[extname(key)] ?? "application/octet-stream",
				};
				sizes.set(`${target}/${key}`, hashed.size);
			}
		}
		if (Object.keys(files[target]).length === 0)
			return yield* Effect.fail(
				new WebDeploymentError({
					message: `Empty ${target} deployment.`,
				}),
			);
	}
	return {
		files,
		sizes,
	};
});

/** Product admission stays local; Terraform/provider owns all remote I/O and settlement. */
export const prepareWebDeploymentFx = Effect.fn("prepareWebDeploymentFx")(function* ({
	environment,
	outputDirectory,
	publicationFile,
}: prepareWebDeploymentFx.Props) {
	if (
		!isAbsolute(outputDirectory) ||
		resolve(outputDirectory) !== outputDirectory ||
		!isAbsolute(publicationFile) ||
		resolve(publicationFile) !== publicationFile
	)
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Deployment artifacts require absolute normalized paths.",
			}),
		);
	const output = join(outputDirectory, "deployment.json");
	yield* Effect.tryPromise({
		try: () =>
			rm(output, {
				force: true,
			}),
		catch: () =>
			new WebDeploymentError({
				message: "Cannot retire the previous deployment admission.",
			}),
	});
	const { files, sizes } = yield* readInventoryFx(outputDirectory);
	if (files.site["index.html"] === undefined || files.site["_shell.html"] === undefined)
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Missing root HTML entrypoint or SPA shell.",
			}),
		);
	if (Object.keys(files.cdn).some((key) => key.endsWith(".html")))
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Application CDN cannot publish documents.",
			}),
		);
	const projects: WebDeploymentSchema.Type["projects"] = {};
	for (const target of channels) {
		const catalog = files[target]["catalog.json"];
		if (catalog === undefined)
			return yield* Effect.fail(
				new WebDeploymentError({
					message: `Missing ${target} catalog.`,
				}),
			);
		const channel = yield* readJsonFx(catalog.source, PackChannelSchema);
		if (channel.channel !== target)
			return yield* Effect.fail(
				new WebDeploymentError({
					message: `Catalog channel does not match ${target}.`,
				}),
			);
		for (const [key, file] of Object.entries(files[target]).filter(([key]) =>
			key.endsWith("/pack.json"),
		)) {
			const pack = yield* readJsonFx(file.source, GamePackSchema);
			const prefix = key.slice(0, -"pack.json".length);
			if (prefix.split("/").at(-2) !== encodeGameProjectFileStemFn(pack.projectId))
				return yield* Effect.fail(
					new WebDeploymentError({
						message: `Pack identity differs from ${target}/${key}.`,
					}),
				);
			for (const resource of pack.resources) {
				const extension =
					resource.type === "music" || resource.type === "sfx" ? "ogg" : "avif";
				const resourceKey = `${prefix}assets/${resource.version}.${extension}`;
				if (
					files[target][resourceKey]?.sha256 !== resource.version ||
					sizes.get(`${target}/${resourceKey}`) !== resource.size
				)
					return yield* Effect.fail(
						new WebDeploymentError({
							message: `Missing or changed pack asset: ${target}/${resourceKey}`,
						}),
					);
			}
			projects[`${target}/${prefix}`] = {
				target,
				prefix: `${prefix}assets/`,
				keep: Object.keys(files[target])
					.filter((key) => key.startsWith(`${prefix}assets/`))
					.map((key) => key.slice(`${prefix}assets/`.length))
					.sort(),
			};
		}
	}
	const publication = yield* hashFileFx(publicationFile);
	const receipt = `publication-receipts/${publication.sha256}.json`;
	const receiptFile = files.public[receipt];
	if (receiptFile === undefined)
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Missing current publication receipt.",
			}),
		);
	const parsedReceipt = yield* readJsonFx(receiptFile.source, receiptSchema);
	if (parsedReceipt.hash !== publication.sha256)
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Publication receipt does not match the build.",
			}),
		);
	const deployment = {
		environment,
		files,
		projects,
		receipt,
	} satisfies WebDeploymentSchema.Type;
	yield* Effect.tryPromise({
		try: async () => {
			await writeFile(`${output}.pending`, JSON.stringify(deployment));
			await rename(`${output}.pending`, output);
		},
		catch: () =>
			new WebDeploymentError({
				message: "Cannot write the admitted Terraform publication inputs.",
			}),
	}).pipe(
		Effect.ensuring(
			Effect.promise(() =>
				rm(`${output}.pending`, {
					force: true,
				}),
			),
		),
	);
	return output;
});

export namespace prepareWebDeploymentFx {
	export interface Props {
		readonly environment: "dev" | "prod";
		readonly outputDirectory: string;
		readonly publicationFile: string;
	}
}
