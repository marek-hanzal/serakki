import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir } from "node:fs/promises";
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Effect } from "effect";
import { WebDeploymentError } from "../error/WebDeploymentError";
import type { WebDeploymentSchema } from "../schema/WebDeploymentSchema";

const contentTypes: Readonly<Record<string, string>> = {
	".html": "text/html",
	".js": "text/javascript",
	".mjs": "text/javascript",
	".wasm": "application/wasm",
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
			return hash.digest("hex");
		},
		catch: () =>
			new WebDeploymentError({
				message: `Cannot hash a stable regular deployment file: ${source}`,
			}),
	});

/** Terraform publishes the admitted bytes from the original compiler directory. */
export const prepareWebDeploymentFx = Effect.fn("prepareWebDeploymentFx")(function* ({
	environment,
	sourceDirectory,
	applicationDirectory,
}: {
	readonly environment: WebDeploymentSchema.Type["environment"];
	readonly sourceDirectory: string;
	readonly applicationDirectory: string;
}) {
	if (
		[
			sourceDirectory,
			applicationDirectory,
		].some((path) => !isAbsolute(path) || resolve(path) !== path)
	)
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Website output requires absolute normalized paths.",
			}),
		);
	const relativeDirectory = relative(sourceDirectory, applicationDirectory);
	if (
		isAbsolute(relativeDirectory) ||
		relativeDirectory === ".." ||
		relativeDirectory.startsWith(`..${sep}`)
	)
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Website output must remain within the checkout.",
			}),
		);
	const files: WebDeploymentSchema.Type["files"] = {};
	const pending = [
		applicationDirectory,
	];
	while (pending.length > 0) {
		const directory = pending.pop();
		if (directory === undefined) break;
		const entries = yield* Effect.tryPromise({
			try: () =>
				readdir(directory, {
					withFileTypes: true,
				}),
			catch: () =>
				new WebDeploymentError({
					message: `Cannot read website output: ${directory}`,
				}),
		});
		for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
			const source = join(directory, entry.name);
			if (entry.isDirectory()) {
				pending.push(source);
				continue;
			}
			const key = relative(applicationDirectory, source).split(sep).join("/");
			files[key] = {
				source: relative(sourceDirectory, source).split(sep).join("/"),
				sha256: yield* hashFileFx(source),
				content_type: contentTypes[extname(key)] ?? "application/octet-stream",
			};
		}
	}
	for (const path of [
		"index.html",
		"board-demo/index.html",
		"production-demo/index.html",
		"studio-demo/index.html",
	]) {
		if (files[path] === undefined)
			return yield* Effect.fail(
				new WebDeploymentError({
					message: `Missing public page: ${path}`,
				}),
			);
	}
	return {
		environment,
		files,
	} satisfies WebDeploymentSchema.Type;
});
