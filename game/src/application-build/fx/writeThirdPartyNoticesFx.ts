import { readFile, readdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { z } from "zod";

const packageSchema = z.looseObject({
	name: z.string().min(1),
	version: z.string().min(1),
	license: z.string().optional(),
	licenses: z
		.array(
			z.looseObject({
				type: z.string(),
			}),
		)
		.optional(),
});

const lockSchema = z.looseObject({
	packages: z.record(
		z.string(),
		z.looseObject({
			dev: z.boolean().optional(),
			optional: z.boolean().optional(),
		}),
	),
});

/** Root omissions are tied to an exact released version, never inferred from a license label. */
const canonicalLicenses = {
	"@audio/resample-polyphase@1.1.0": [
		"audio-opus.txt",
	],
} satisfies Readonly<Record<string, readonly string[]>>;

const readPackageNoticeFilesFx = (root: string) =>
	Effect.gen(function* () {
		const files: string[] = [];
		const directories = [
			root,
		];
		while (directories.length > 0) {
			const directory = directories.pop();
			if (directory === undefined) break;
			// A cancelled discovery never queues the next directory or starts its file reads.
			const entries = yield* Effect.tryPromise({
				try: () =>
					readdir(directory, {
						withFileTypes: true,
					}),
				catch: (cause) => cause,
			});
			for (const entry of entries) {
				const path = join(directory, entry.name);
				if (entry.isDirectory() && entry.name !== "node_modules") directories.push(path);
				if (
					entry.isFile() &&
					/^(?:licen[cs]e|copying|notice|patents)(?:[._-].*)?$/i.test(entry.name)
				)
					files.push(path);
			}
		}
		return yield* Effect.forEach(
			files.sort(),
			(file) =>
				Effect.tryPromise({
					try: (signal) =>
						readFile(file, {
							encoding: "utf8",
							signal,
						}),
					catch: (cause) => cause,
				}).pipe(
					Effect.map((text) => ({
						file,
						text,
					})),
				),
			{
				concurrency: "unbounded",
			},
		);
	});

const readRootLicenseFallbackFx = (
	root: string,
	metadata: z.infer<typeof packageSchema>,
	publicRoot: string,
) =>
	Effect.gen(function* () {
		const identity = `${metadata.name}@${metadata.version}`;
		const canonical = Object.entries(canonicalLicenses).find(([key]) => key === identity)?.[1];
		if (canonical !== undefined)
			return yield* Effect.forEach(
				canonical,
				(name) =>
					Effect.tryPromise({
						try: async (signal) => {
							const text = await readFile(join(publicRoot, "licenses", name), {
								encoding: "utf8",
								signal,
							});
							if (!text.trim())
								throw new Error(
									`Empty canonical license for ${identity}: ${name}.`,
								);
							return `--- public/licenses/${name} ---\n${text}`;
						},
						catch: (cause) => cause,
					}),
				{
					concurrency: "unbounded",
				},
			);
		return yield* Effect.tryPromise({
			try: async (signal) => {
				if (/^@(?:esbuild\/|rolldown\/binding-|koromix\/koffi-)/.test(metadata.name)) {
					const owner = match(metadata.name)
						.with(P.string.startsWith("@esbuild/"), () => ({
							name: "esbuild",
							license: "LICENSE.md",
						}))
						.with(P.string.startsWith("@koromix/koffi-"), () => ({
							name: "koffi",
							license: "LICENSE.txt",
						}))
						.otherwise(() => ({
							name: "rolldown",
							license: "LICENSE",
						}));
					const requireFn = createRequire(join(root, "package.json"));
					// Koffi exposes its entrypoint, but keeps package metadata behind its export map.
					const ownerFile =
						owner.name === "koffi"
							? join(dirname(requireFn.resolve("koffi")), "package.json")
							: requireFn.resolve(`${owner.name}/package.json`);
					const ownerMetadata = packageSchema.parse(
						JSON.parse(
							await readFile(ownerFile, {
								encoding: "utf8",
								signal,
							}),
						),
					);
					if (ownerMetadata.version !== metadata.version)
						throw new Error(
							`License owner version mismatch for ${identity}: ${ownerMetadata.version}.`,
						);
					const file = join(dirname(ownerFile), owner.license);
					const text = await readFile(file, {
						encoding: "utf8",
						signal,
					});
					if (!text.trim())
						throw new Error(`Empty license owner text for ${identity}: ${file}.`);
					return [
						`--- ${relative(resolve(), file).replaceAll("\\", "/")} (${owner.name}@${ownerMetadata.version}) ---\n${text}`,
					];
				}
				throw new Error(
					`Missing root license for ${identity}; supply public/licenses/dependency-supplements/${encodeURIComponent(metadata.name)}@${metadata.version}.txt.`,
				);
			},
			catch: (cause) => cause,
		});
	});

const readPackageNoticesFx = (
	path: string,
	packageRoot: string,
	publicRoot: string,
	optional: boolean,
) =>
	Effect.gen(function* () {
		const root = resolve(packageRoot, path);
		const metadata = yield* Effect.tryPromise({
			try: async (signal) => {
				try {
					return packageSchema.parse(
						JSON.parse(
							await readFile(join(root, "package.json"), {
								encoding: "utf8",
								signal,
							}),
						),
					);
				} catch (cause) {
					// Lockfiles retain optional packages for platforms not installed on this builder.
					if (!optional) throw cause;
					if (cause instanceof Error && "code" in cause && cause.code === "ENOENT")
						return undefined;
					throw cause;
				}
			},
			catch: (cause) => cause,
		});
		if (metadata === undefined) return undefined;
		const identity = `${metadata.name}@${metadata.version}`;
		const texts = yield* readPackageNoticeFilesFx(root);
		const sections: string[] = [];
		const supplement = `dependency-supplements/${encodeURIComponent(metadata.name)}@${metadata.version}.txt`;
		const supplementText = yield* Effect.tryPromise({
			try: (signal) =>
				readFile(join(publicRoot, "licenses", supplement), {
					encoding: "utf8",
					signal,
				}).catch((cause: unknown) => {
					if (cause instanceof Error && "code" in cause && cause.code === "ENOENT")
						return undefined;
					throw cause;
				}),
			catch: (cause) => cause,
		});
		const requiresSupplement = [
			"@jsquash/avif",
			"@jsquash/jpeg",
			"@jsquash/webp",
			"@resvg/resvg-wasm",
		].includes(metadata.name);
		if (requiresSupplement && !supplementText?.trim())
			return yield* Effect.fail(
				new Error(`Missing required codec notice: public/licenses/${supplement}.`),
			);
		if (supplementText !== undefined) {
			if (!supplementText.trim())
				return yield* Effect.fail(
					new Error(`Empty license supplement: public/licenses/${supplement}.`),
				);
			sections.push(`--- public/licenses/${supplement} ---\n${supplementText}`);
		}
		const hasRootLicense = texts.some(
			({ file, text }) =>
				dirname(file) === root &&
				/^(?:licen[cs]e|copying)(?:[._-].*)?$/i.test(file.slice(root.length + 1)) &&
				text.trim().length > 0,
		);
		if (!hasRootLicense && supplementText === undefined)
			sections.push(...(yield* readRootLicenseFallbackFx(root, metadata, publicRoot)));
		for (const { file, text } of texts)
			sections.push(`--- ${relative(root, file).replaceAll("\\", "/")} ---\n${text}`);
		return {
			identity,
			path,
			text: `${identity}\nInstalled path: ${path}\nLicense metadata: ${metadata.license ?? JSON.stringify(metadata.licenses) ?? "not declared"}\n\n${sections.join("\n\n")}`,
		};
	});

/** Inventory production JavaScript trees and the explicitly linked native components. */
export const writeThirdPartyNoticesFx = Effect.fn("writeThirdPartyNoticesFx")(function* (
	publicRoot: string,
	packageRoot = ".",
) {
	const { lock, application } = yield* Effect.tryPromise({
		try: async (signal) => ({
			lock: lockSchema.parse(
				JSON.parse(
					await readFile(join(packageRoot, "package-lock.json"), {
						encoding: "utf8",
						signal,
					}),
				),
			),
			application: z
				.looseObject({
					dependencies: z.record(z.string(), z.string()),
				})
				.parse(
					JSON.parse(
						await readFile(join(packageRoot, "package.json"), {
							encoding: "utf8",
							signal,
						}),
					),
				),
		}),
		catch: (cause) => cause,
	});
	const directPaths = new Set(
		Object.keys(application.dependencies).map((name) => `node_modules/${name}`),
	);
	const paths = new Set([
		...Object.entries(lock.packages)
			.filter(([path, entry]) => path !== "" && entry.dev !== true)
			.map(([path]) => path),
		...directPaths,
	]);
	const engineNotices = yield* Effect.tryPromise({
		try: async (signal) => {
			const text = await readFile(join(publicRoot, "licenses", "engine.txt"), {
				encoding: "utf8",
				signal,
			});
			if (!text.trim()) throw new Error("Empty native C++ engine notices.");
			return text;
		},
		catch: (cause) => cause,
	});
	const packages: {
		identity: string;
		path: string;
		text: string;
	}[] = [];
	for (const path of [
		...paths,
	].sort()) {
		const entry = yield* readPackageNoticesFx(
			path,
			packageRoot,
			publicRoot,
			lock.packages[path]?.optional === true && !directPaths.has(path),
		);
		if (entry !== undefined) packages.push(entry);
	}
	packages.sort((left, right) => {
		const leftKey = `${left.identity}\0${left.path}`;
		const rightKey = `${right.identity}\0${right.path}`;
		if (leftKey === rightKey) return 0;
		return leftKey < rightKey ? -1 : 1;
	});
	// The build retains this output until its accepted native write settles.
	yield* Effect.tryPromise({
		try: () =>
			writeFile(
				join(publicRoot, "licenses", "THIRD-PARTY-NOTICES.txt"),
				[
					"Serakki third-party software notices",
					"",
					"Generated from package-lock.json, installed production dependencies and native C++ notices.",
					"This deliberately includes dependencies used by browser workers, the server and desktop.",
					"Some listed components are used only during build or by another Serakki distribution.",
					"Each component retains its own license; Serakki's application license does not replace it.",
					"Static notices accompany this report in the same licenses directory.",
					`\n${"=".repeat(80)}\n\n${engineNotices}`,
					...packages.map(({ text }) => `\n${"=".repeat(80)}\n\n${text}`),
				].join("\n"),
			),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
});
