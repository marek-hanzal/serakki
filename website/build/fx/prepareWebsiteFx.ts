import { createHash } from "node:crypto";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { Clock, Effect } from "effect";
import { compileGameDirectoryFx } from "~/game-config-compiler/fx/compileGameDirectoryFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import { GameProjectManifestFileName } from "~/game-config-source/constant/GameProjectReference";
import { readResourceMetadataFx } from "~/game-config-resource/fx/readResourceMetadataFx";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { WebsitePlaygroundSchema } from "../../src/playground/schema/WebsitePlaygroundSchema";
import { websiteBoardSlots } from "../../src/playground/fn/readWebsiteTemplateFn";
import { readWebsiteBindingIssueFn } from "../../src/playground/fn/readWebsiteBindingIssueFn";
import { WebsiteBindingsSchema } from "../../src/playground/schema/WebsiteBindingsSchema";
import { writeWebsiteMediaFx } from "./writeWebsiteMediaFx";
import { writeWebsiteAgentDocumentsFx } from "./writeWebsiteAgentDocumentsFx";

const readVisualCacheVersionFx = Effect.fn("prepareWebsiteFx.readVisualCacheVersionFx")(
	(paths: ReadonlyArray<string>) =>
		Effect.tryPromise({
			try: async () => {
				const version = createHash("sha256");
				for (const path of paths) {
					version
						.update(path)
						.update("\0")
						.update(await readFile(path))
						.update("\0");
				}
				return version.digest("hex");
			},
			catch: (cause) => cause,
		}),
);

/** CLI validation and the website use the same compiler; imported media needs no package round trip. */
export const prepareWebsiteFx = Effect.fn("prepareWebsiteFx")(function* () {
	const started = yield* Clock.currentTimeMillis;
	const projectRoot = resolve("game/serakki-web");
	const outputRoot = resolve(".out/website-playground");
	const publicRoot = join(outputRoot, "public");
	const cacheRoot = resolve(".out/cache/website-media");
	const renditionVersion = yield* readVisualCacheVersionFx([
		"src/game-config-resource/fx/resizeVisualResourceFileFx.ts",
		"src/game-config-resource/fx/writeCachedVisualResourceFx.ts",
		"src/game-config-resource/constant/ArtworkLimits.ts",
		"website/build/fx/writeWebsiteMediaFx.ts",
	]);
	const compilation = yield* compileGameDirectoryFx({
		input: projectRoot,
	});
	const config = yield* assertGameConfigValidFx(compilation);
	const identity = compilation.projectIdentity;
	if (identity === undefined)
		return yield* Effect.fail(new Error("Website project has no identity."));
	const manifest = yield* Effect.tryPromise({
		try: async () =>
			GameProjectManifestSchema.parse(
				JSON.parse(await readFile(join(projectRoot, GameProjectManifestFileName), "utf8")),
			),
		catch: (cause) => cause,
	});
	const compiled = yield* Clock.currentTimeMillis;
	yield* Effect.log(`Website preparation: validation ${compiled - started} ms.`);
	yield* Effect.tryPromise({
		try: async () => {
			await rm(outputRoot, {
				recursive: true,
				force: true,
			});
			await mkdir(outputRoot, {
				recursive: true,
			});
			await cp(resolve("website/public"), publicRoot, {
				recursive: true,
			});
		},
		catch: (cause) => cause,
	});
	yield* writeWebsiteAgentDocumentsFx(publicRoot);
	const bindings = yield* Effect.try({
		try: () => WebsiteBindingsSchema.parse(JSON.parse(config.meta.introduction ?? "")),
		catch: (cause) =>
			new Error("Serakki Web Introduction must contain the website bindings JSON.", {
				cause,
			}),
	});
	const mediaStarted = yield* Clock.currentTimeMillis;
	yield* writeWebsiteMediaFx({
		config,
		resources: compilation.resources,
		publicRoot,
		images: bindings.images,
		cache: {
			directory: join(cacheRoot, "renditions"),
			version: renditionVersion,
		},
	});
	const mediaFinished = yield* Clock.currentTimeMillis;
	yield* Effect.log(`Website preparation: media ${mediaFinished - mediaStarted} ms.`);
	const resources: WebsitePlaygroundSchema.Type["resources"] = [];
	for (const resource of compilation.resources) {
		const metadata = yield* readResourceMetadataFx(
			join(projectRoot, resource.type, `${resource.uid}.json`),
		);
		const url = `/media/playground/${resource.uid}.${resource.type === "music" || resource.type === "sfx" ? "ogg" : "avif"}`;
		const published = join(publicRoot, url.slice(1));
		const body = yield* Effect.tryPromise({
			try: () => readFile(published),
			catch: (cause) => cause,
		});
		const version = createHash("sha256").update(body).digest("hex");
		resources.push({
			uid: resource.uid,
			type: resource.type,
			title: metadata.title,
			size: body.byteLength,
			version,
			url,
		});
	}
	const data = yield* Effect.try({
		try: () => {
			const data = WebsitePlaygroundSchema.parse({
				...bindings,
				config,
				resources,
				version: parseVersionFn(identity.version),
				projectRevision: manifest.revision,
			});
			for (const [role, imageUid] of Object.entries(data.images)) {
				if (
					!compilation.resources.some(
						({ uid, type }) => uid === imageUid && type === "image",
					)
				)
					throw new Error(
						`Website Image role ${role} references missing Image ${imageUid}.`,
					);
			}
			return data;
		},
		catch: (cause) => cause,
	});
	for (const slot of websiteBoardSlots) {
		const issue = readWebsiteBindingIssueFn(data, {
			kind: "board",
			slot,
		});
		if (issue !== undefined) yield* Effect.logWarning(issue);
	}
	const lineIssue = readWebsiteBindingIssueFn(data, {
		kind: "lines",
	});
	if (lineIssue !== undefined) yield* Effect.logWarning(lineIssue);

	for (const [slot] of data.discoveries.entries()) {
		const issue = readWebsiteBindingIssueFn(data, {
			kind: "discovery",
			slot,
		});
		if (issue !== undefined) yield* Effect.logWarning(issue);
	}
	yield* Effect.tryPromise({
		try: () => writeFile(join(outputRoot, "data.json"), `${JSON.stringify(data)}\n`),
		catch: (cause) => cause,
	});
	yield* Effect.log(
		`Website playground: ${resources.length} source resources, ${resources.reduce((total, resource) => total + resource.size, 0)} bytes.`,
	);
	const finished = yield* Clock.currentTimeMillis;
	yield* Effect.log(`Website preparation: total ${finished - started} ms.`);
});
