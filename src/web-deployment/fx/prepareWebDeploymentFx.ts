import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile, readdir } from "node:fs/promises";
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
	"application",
	"website",
	"public",
	"premium",
	"community",
] as const;
const channels = [
	"public",
	"premium",
	"community",
] as const;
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

const readInventoryFx = Effect.fn("readInventoryFx")(function* (
	directories: prepareWebDeploymentFx.Props["directories"],
	sourceDirectory: string,
) {
	const files: WebDeploymentSchema.Type["files"] = {
		application: {},
		website: {},
		public: {},
		premium: {},
		community: {},
	};
	const sizes = new Map<string, number>();
	for (const target of targets) {
		const directory = directories[target];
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
					source: relative(sourceDirectory, source).split(sep).join("/"),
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
	sourceDirectory,
	directories,
	programs,
}: prepareWebDeploymentFx.Props) {
	for (const source of [
		sourceDirectory,
		...Object.values(directories),
		...Object.values(programs),
	]) {
		if (!isAbsolute(source) || resolve(source) !== source)
			return yield* Effect.fail(
				new WebDeploymentError({
					message: "Deployment artifacts require absolute normalized paths.",
				}),
			);
		const path = relative(sourceDirectory, source);
		if (isAbsolute(path) || path === ".." || path.startsWith(`..${sep}`))
			return yield* Effect.fail(
				new WebDeploymentError({
					message:
						"Deployment artifacts must remain inside the compiler source directory.",
				}),
			);
	}
	const { files, sizes } = yield* readInventoryFx(directories, sourceDirectory);
	if (
		files.application["index.html"] === undefined ||
		files.application["_shell.html"] === undefined
	)
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Missing root HTML entrypoint or SPA shell.",
			}),
		);
	if (Object.keys(files.website).some((key) => files.public[key] !== undefined))
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Website pack collides with the public game inventory.",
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
		const channel = yield* readJsonFx(join(sourceDirectory, catalog.source), PackChannelSchema);
		if (channel.channel !== target)
			return yield* Effect.fail(
				new WebDeploymentError({
					message: `Catalog channel does not match ${target}.`,
				}),
			);
	}
	for (const scope of [
		...channels,
		"website",
	] as const) {
		const target = scope === "website" ? "public" : scope;
		for (const [key, file] of Object.entries(files[scope]).filter(([key]) =>
			key.endsWith("/pack.json"),
		)) {
			const pack = yield* readJsonFx(join(sourceDirectory, file.source), GamePackSchema);
			const prefix = key.slice(0, -"pack.json".length);
			if (prefix.split("/").at(-2) !== encodeGameProjectFileStemFn(pack.projectId))
				return yield* Effect.fail(
					new WebDeploymentError({
						message: `Pack identity differs from ${target}/${key}.`,
					}),
				);
			for (const resource of pack.resources) {
				const extension = readResourceExtensionFn(resource.type, resource.uid);
				const resourceKey = `${prefix}assets/${resource.version}.${extension}`;
				if (
					files[scope][resourceKey]?.sha256 !== resource.version ||
					sizes.get(`${scope}/${resourceKey}`) !== resource.size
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
				keep: Object.keys(files[scope])
					.filter((key) => key.startsWith(`${prefix}assets/`))
					.map((key) => key.slice(`${prefix}assets/`.length))
					.sort(),
			};
		}
	}
	const admittedPrograms: WebDeploymentSchema.Type["programs"] = {
		api: {
			source: programs.api,
			sha256: (yield* hashFileFx(programs.api)).sha256,
			content_type: "text/javascript",
		},
		migration: {
			source: programs.migration,
			sha256: (yield* hashFileFx(programs.migration)).sha256,
			content_type: "text/javascript",
		},
	};
	return {
		environment,
		files,
		programs: admittedPrograms,
		projects,
	} satisfies WebDeploymentSchema.Type;
});

export namespace prepareWebDeploymentFx {
	export interface Props {
		readonly environment: WebDeploymentSchema.Type["environment"];
		readonly sourceDirectory: string;
		readonly directories: Readonly<Record<keyof WebDeploymentSchema.Type["files"], string>>;
		readonly programs: Readonly<Record<keyof WebDeploymentSchema.Type["programs"], string>>;
	}
}
