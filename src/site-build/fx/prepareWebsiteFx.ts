import { copyFile, cp, lstat, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { basename, dirname, resolve, join, sep } from "node:path";
import { Clock, Effect, Result } from "effect";
import { isMatching, P } from "ts-pattern";
import { buildGameDirectoryFx } from "~/game-build/fx/buildGameDirectoryFx";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { writeHostedPackFx } from "~/hosted-publication/fx/writeHostedPackFx";
import { WebsitePlaygroundSchema } from "~/site-playground/schema/WebsitePlaygroundSchema";
import { readWebsitePlaygroundFn } from "~/site-playground/fn/readWebsitePlaygroundFn";
import { websiteBoardSlots } from "~/site-playground/constant/websiteBoardSlots";
import { readWebsiteBindingIssueFn } from "~/site-playground/fn/readWebsiteBindingIssueFn";
import { WebsiteImagesSchema } from "~/site-playground/schema/WebsiteImagesSchema";
import { websiteDiscoverySlots } from "~/site-playground/constant/websiteDiscoverySlots";
import { writeWebsiteMediaFx } from "./writeWebsiteMediaFx";
import { writeWebsiteAgentDocumentsFx } from "./writeWebsiteAgentDocumentsFx";
import { writeWikiPublicationFx } from "../../wiki/fx/writeWikiPublicationFx";
import { writeThirdPartyNoticesFx } from "~/application-build/fx/writeThirdPartyNoticesFx";

export namespace prepareWebsiteFx {
	export interface Props {
		readonly project?: string;
		readonly prepared?: string;
	}
}

/** Missing output folders inherit their nearest real parent; unresolved aliases stay rejected. */
const readPhysicalOutputRootFx = Effect.fn("readPhysicalWebsiteOutputRootFx")(function* (
	outputRoot: string,
) {
	let current = outputRoot;
	const tail: string[] = [];
	while (true) {
		const physical = yield* Effect.tryPromise({
			try: () => realpath(current),
			catch: (cause) => cause,
		}).pipe(Effect.result);
		if (Result.isSuccess(physical)) {
			if (tail.length === 0) {
				const entry = yield* Effect.tryPromise({
					try: () => lstat(current),
					catch: (cause) => cause,
				});
				// Replacing a final alias would change the output's physical identity after rm.
				if (entry.isSymbolicLink())
					return yield* Effect.fail(
						new Error("The generated website output must not be a symlink."),
					);
			}
			return resolve(physical.success, ...tail);
		}
		if (
			!isMatching(
				{
					code: "ENOENT",
				},
				physical.failure,
			)
		)
			return yield* Effect.fail(physical.failure);
		const entry = yield* Effect.tryPromise({
			try: () => lstat(current),
			catch: (cause) => cause,
		}).pipe(Effect.result);
		// A present entry whose realpath failed is a dangling alias or a changing filesystem.
		if (Result.isSuccess(entry)) return yield* Effect.fail(physical.failure);
		if (
			!isMatching(
				{
					code: "ENOENT",
				},
				entry.failure,
			)
		)
			return yield* Effect.fail(entry.failure);
		const parent = dirname(current);
		if (parent === current) return yield* Effect.fail(physical.failure);
		tail.unshift(basename(current));
		current = parent;
	}
});

/** One admitted game directory supplies both SSR metadata and the common hosted pack. */
// @PLAYTEST Review publication of PLAYTEST.md at closure without discarding the accepted historical agreement.
export const prepareWebsiteFx = Effect.fn("prepareWebsiteFx")(function* ({
	project = "game/serakki-web",
	prepared,
}: prepareWebsiteFx.Props = {}) {
	const started = yield* Clock.currentTimeMillis;
	const projectRoot = resolve(project);
	const outputRoot = resolve(".out/website-playground");
	// Conservatively reject case aliases too: macOS may resolve them to the same source.
	const projectBoundary = projectRoot.normalize("NFC").toLowerCase();
	const outputBoundary = outputRoot.normalize("NFC").toLowerCase();
	if (
		projectBoundary === outputBoundary ||
		projectBoundary.startsWith(`${outputBoundary}${sep}`) ||
		outputBoundary.startsWith(join(projectBoundary, sep))
	)
		return yield* Effect.fail(
			new Error("The selected project must not overlap the generated website output."),
		);
	const publicRoot = join(outputRoot, "public");
	const desktop = process.env.SERAKKI_HOST !== "cloud";
	const localPack =
		process.env.SERAKKI_PUBLIC_ORIGIN === undefined ||
		process.env.SERAKKI_WEB_ENVIRONMENT === "local";
	const packBaseUrl = localPack
		? new URL("/__packs", process.env.SERAKKI_APP_ORIGIN ?? "http://127.0.0.1:4173").href
		: process.env.SERAKKI_PUBLIC_ORIGIN;
	// Prepared input is only this invocation's canonical Build, outside the replaced website output.
	if (prepared !== undefined && resolve(prepared) !== join(projectRoot, "build"))
		return yield* Effect.fail(
			new Error("Prepared website input must be the selected project's build."),
		);
	const physicalProjectBoundary = (yield* Effect.tryPromise({
		try: () => realpath(projectRoot),
		catch: (cause) => cause,
	}))
		.normalize("NFC")
		.toLowerCase();
	const physicalOutputBoundary = (yield* readPhysicalOutputRootFx(outputRoot))
		.normalize("NFC")
		.toLowerCase();
	if (
		physicalProjectBoundary === physicalOutputBoundary ||
		physicalProjectBoundary.startsWith(`${physicalOutputBoundary}${sep}`) ||
		physicalOutputBoundary.startsWith(join(physicalProjectBoundary, sep))
	)
		return yield* Effect.fail(
			new Error("The selected project must not overlap the generated website output."),
		);
	const compiledInput =
		prepared ??
		(yield* buildGameDirectoryFx({
			input: projectRoot,
		})).build;
	const directory = yield* readGameDirectoryFx({
		input: compiledInput,
	});
	const config = directory.config;
	const compiled = yield* Clock.currentTimeMillis;
	yield* Effect.log(`Website preparation: validation ${compiled - started} ms.`);
	// Join each accepted mutation before cancellation can release this output to another build.
	yield* Effect.tryPromise({
		try: () =>
			rm(outputRoot, {
				recursive: true,
				force: true,
			}),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
	yield* Effect.tryPromise({
		try: () =>
			mkdir(outputRoot, {
				recursive: true,
			}),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
	yield* Effect.tryPromise({
		try: () =>
			cp(resolve("public"), publicRoot, {
				recursive: true,
			}),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
	// Join every accepted copy and retain sibling failures before releasing the output.
	if (desktop)
		yield* Effect.forEach(
			[
				{
					source: ".pr/brand/serakki-logo.png",
					name: "hero.png",
				},
				{
					source: ".pr/brand/serakki-mini-logo.png",
					name: "mini-hero.png",
				},
				{
					source: "assets/icon-512.png",
					name: "icon-512.png",
				},
			],
			({ source, name }) =>
				Effect.tryPromise({
					try: () => copyFile(resolve(source), join(publicRoot, name)),
					catch: (cause) => cause,
				}).pipe(Effect.uninterruptible),
			{
				concurrency: "unbounded",
				discard: true,
			},
		);
	const legalRoot = join(publicRoot, "legal");
	yield* Effect.tryPromise({
		try: () =>
			mkdir(legalRoot, {
				recursive: true,
			}),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
	yield* Effect.forEach(
		[
			"EULA.md",
			"TERMS.md",
			"PRIVACY.md",
			"PLAYTEST.md",
		],
		(name) =>
			Effect.tryPromise({
				try: () =>
					copyFile(
						fileURLToPath(new URL(`../../../${name}`, import.meta.url)),
						join(legalRoot, name),
					),
				catch: (cause) => cause,
			}).pipe(Effect.uninterruptible),
		{
			concurrency: "unbounded",
			discard: true,
		},
	);
	yield* writeThirdPartyNoticesFx(publicRoot);
	yield* writeWebsiteAgentDocumentsFx(publicRoot);
	yield* writeWikiPublicationFx(publicRoot);
	const sourceResources = directory.resources.map((resource) => ({
		...resource,
		title: resource.metadata.title,
	}));
	const imageBindings: Record<string, string> = {};
	for (const role of WebsiteImagesSchema.keyType.options) {
		const matches = sourceResources.filter((resource) =>
			isMatching(
				{
					type: P.union("artwork", "image"),
					title: role,
				},
				resource,
			),
		);
		if (matches.length !== 1)
			return yield* Effect.fail(
				new Error(
					`Website visual role "${role}": expected exactly one Artwork or Image with this title in ${project}, found ${matches.length}.`,
				),
			);
		imageBindings[role] = matches[0].uid;
	}
	const images = yield* Effect.try({
		try: () => WebsiteImagesSchema.parse(imageBindings),
		catch: (cause) => cause,
	});
	const mediaStarted = yield* Clock.currentTimeMillis;
	const publication = yield* writeHostedPackFx({
		directory,
		baseUrl: `${packBaseUrl}/site`,
		outputDirectory: join(outputRoot, "pack", "site"),
	});
	yield* writeWebsiteMediaFx({
		config,
		resources: sourceResources,
		publicRoot,
		images,
	});
	if (localPack) {
		yield* Effect.tryPromise({
			try: () =>
				cp(join(outputRoot, "pack"), join(publicRoot, "__packs"), {
					recursive: true,
				}),
			catch: (cause) => cause,
		}).pipe(Effect.uninterruptible);
	}
	const mediaFinished = yield* Clock.currentTimeMillis;
	yield* Effect.log(`Website preparation: media ${mediaFinished - mediaStarted} ms.`);
	const data = yield* Effect.try({
		try: () =>
			WebsitePlaygroundSchema.parse(
				readWebsitePlaygroundFn({
					pack: publication.pack,
					images,
					packUrl: publication.url,
					packHash: publication.hash,
				}),
			),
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
	// biome-ignore lint/plugin/review-if-heavy-block: Board, Line and discovery bindings are checked independently after the playground snapshot is available.
	if (lineIssue !== undefined) yield* Effect.logWarning(lineIssue);

	for (const slot of websiteDiscoverySlots) {
		const issue = readWebsiteBindingIssueFn(data, {
			kind: "discovery",
			slot,
		});
		if (issue !== undefined) yield* Effect.logWarning(issue);
	}
	yield* Effect.tryPromise({
		try: () => writeFile(join(outputRoot, "data.json"), `${JSON.stringify(data)}\n`),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
	yield* Effect.log(
		`Website playground: ${publication.pack.resources.length} pack resources, ${publication.pack.resources.reduce((total, resource) => total + resource.size, 0)} bytes.`,
	);
	const finished = yield* Clock.currentTimeMillis;
	yield* Effect.log(`Website preparation: total ${finished - started} ms.`);
});
