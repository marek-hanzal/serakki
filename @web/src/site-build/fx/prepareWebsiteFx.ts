import { copyFile, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { basename, join } from "node:path";
import { Clock, Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { WebsitePlaygroundSchema } from "~web/site-playground/schema/WebsitePlaygroundSchema";
import { readWebsitePlaygroundFn } from "~web/site-playground/fn/readWebsitePlaygroundFn";
import { websiteBoardSlots } from "~web/site-playground/constant/websiteBoardSlots";
import { readWebsiteBindingIssueFn } from "~web/site-playground/fn/readWebsiteBindingIssueFn";
import { WebsiteImagesSchema } from "~web/site-playground/schema/WebsiteImagesSchema";
import { websiteDiscoverySlots } from "~web/site-playground/constant/websiteDiscoverySlots";
import { writeWebsiteMediaFx } from "./writeWebsiteMediaFx";
import { writeWebsiteAgentDocumentsFx } from "./writeWebsiteAgentDocumentsFx";
import { writeWikiPublicationFx } from "../../wiki/fx/writeWikiPublicationFx";
import { writeThirdPartyNoticesFx } from "~/application-build/fx/writeThirdPartyNoticesFx";

/** CLI owns compilation and validation; Web derives its page data from that exact pack. */
export const prepareWebsiteFx = Effect.fn("prepareWebsiteFx")(function* () {
	const started = yield* Clock.currentTimeMillis;
	const packRoot = fileURLToPath(new URL("../../../../project/serakki-web/build", import.meta.url));
	const source = yield* Effect.tryPromise(() => readFile(join(packRoot, "pack.json")));
	const pack = yield* Effect.try(() => GamePackSchema.parse(JSON.parse(source.toString("utf8"))));
	const packHash = createHash("sha256").update(source).digest("hex");
	const outputRoot = fileURLToPath(
		new URL("../../../.out/site", import.meta.url),
	);
	const publicRoot = join(outputRoot, "public");
	const packUrl = new URL(
		`/__packs/site/${packHash}/pack.json`,
		process.env.SERAKKI_APP_ORIGIN ?? "http://127.0.0.1:4173",
	).href;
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
			cp(fileURLToPath(new URL("../../../static", import.meta.url)), publicRoot, {
				recursive: true,
				filter: (source) => basename(source) !== ".DS_Store",
			}),
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
	yield* Effect.tryPromise(() =>
		cp(
			new URL("../../../../@game/resources/licenses", import.meta.url),
			join(publicRoot, "licenses"),
			{
				recursive: true,
			},
		),
	).pipe(Effect.uninterruptible);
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
			"PRIVACY.md",
		],
		(name) =>
			Effect.tryPromise({
				try: () =>
					copyFile(
						fileURLToPath(new URL(`../../../../${name}`, import.meta.url)),
						join(legalRoot, name),
					),
				catch: (cause) => cause,
			}).pipe(Effect.uninterruptible),
		{
			concurrency: "unbounded",
			discard: true,
		},
	);
	yield* writeThirdPartyNoticesFx(
		publicRoot,
		fileURLToPath(new URL("../../../", import.meta.url)),
	);
	yield* writeWebsiteAgentDocumentsFx(publicRoot);
	yield* writeWikiPublicationFx(publicRoot);
	const sourceResources = pack.resources.map((resource) => ({
		...resource,
		path: join(packRoot, readGameResourcePathFn(resource)),
	}));
	const imageBindings: Record<string, number> = {};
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
					`Website visual role "${role}": expected exactly one Artwork or Image with this title in ${packRoot}, found ${matches.length}.`,
				),
			);
		imageBindings[role] = matches[0].uid;
	}
	const images = yield* Effect.try({
		try: () => WebsiteImagesSchema.parse(imageBindings),
		catch: (cause) => cause,
	});
	const mediaStarted = yield* Clock.currentTimeMillis;
	yield* writeWebsiteMediaFx({
		config: pack.config,
		resources: sourceResources,
		publicRoot,
		images,
	});
	const mediaFinished = yield* Clock.currentTimeMillis;
	yield* Effect.log(`Website preparation: media ${mediaFinished - mediaStarted} ms.`);
	const data = yield* Effect.try({
		try: () =>
			WebsitePlaygroundSchema.parse(
				readWebsitePlaygroundFn({
					pack,
					images,
					packUrl,
					packHash,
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
		`Website playground: ${pack.resources.length} pack resources, ${pack.resources.reduce((total, resource) => total + resource.size, 0)} bytes.`,
	);
	const finished = yield* Clock.currentTimeMillis;
	yield* Effect.log(`Website preparation: total ${finished - started} ms.`);
});
