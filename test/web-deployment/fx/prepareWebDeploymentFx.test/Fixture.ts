import { createHash } from "node:crypto";
import { mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { prepareWebDeploymentFx } from "~/web-deployment/fx/prepareWebDeploymentFx";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

export const checksumFn = (data: string) => createHash("sha256").update(data).digest("hex");

export const manifestFn = (id: string, media: string, size = Buffer.byteLength(media)) =>
	JSON.stringify({
		projectId: id,
		version: "1.0",
		serakki: SerakkiAppVersion,
		projectRevision: 1,
		config: GameConfigSchema.parse({
			meta: {
				id,
				title: id,
				runtime: "mini",
				board: {
					width: 1,
					height: 1,
				},
			},
			items: {},
			resources: {
				hero: "hero",
			},
			templates: [],
			start: {
				currentSpace: 0,
				spaces: [],
			},
		}),
		resources: [
			{
				uid: "hero",
				title: "Hero",
				type: "image",
				size,
				version: checksumFn(media),
			},
		],
	});

export async function createFixtureFn() {
	const root = await mkdtemp(join(tmpdir(), "serakki-deployment-"));
	const outputDirectory = join(root, "web");
	const publicationFile = join(root, "publication.json");
	const publication = JSON.stringify({
		games: [],
	});
	const receipt = `publication-receipts/${checksumFn(publication)}.json`;
	const publicProject = encodeGameProjectFileStemFn("project %A");
	const premiumProject = "premium-project";
	const publicBody = "synthetic media";
	const premiumBody = "premium media";
	const publicAsset = `${publicProject}/assets/${checksumFn(publicBody)}.avif`;
	const premiumAsset = `${premiumProject}/assets/${checksumFn(premiumBody)}.avif`;
	const writeFn = async (path: string, data: string) => {
		const destination = join(outputDirectory, path);
		await mkdir(dirname(destination), {
			recursive: true,
		});
		await writeFile(destination, data);
	};
	for (const target of [
		"site",
		"my",
		"studio",
		"game",
	] as const) {
		await writeFn(`${target}/index.html`, `<html>${target}</html>`);
		await writeFn(`${target}/assets/main.js`, `console.log('${target}');`);
		if (target !== "site")
			await writeFn(`${target}/_shell.html`, `<html>${target} shell</html>`);
	}
	for (const channel of [
		"public",
		"premium",
		"community",
	] as const) {
		await writeFn(
			`${channel}/catalog.json`,
			JSON.stringify({
				serakki: SerakkiAppVersion,
				channel,
			}),
		);
		await writeFn(`${channel}/health.json`, '{"status":"ok"}');
	}
	await writeFn(`public/${publicProject}/pack.json`, manifestFn("project %A", publicBody));
	await writeFn(`public/${publicAsset}`, publicBody);
	await writeFn(`premium/${premiumProject}/pack.json`, manifestFn(premiumProject, premiumBody));
	await writeFn(`premium/${premiumAsset}`, premiumBody);
	await writeFn(
		`public/${receipt}`,
		JSON.stringify({
			hash: checksumFn(publication),
		}),
	);
	await writeFile(publicationFile, publication);
	return {
		outputDirectory,
		publicationFile,
		receipt,
		publicProject,
		premiumProject,
		publicBody,
		premiumBody,
		publicAsset,
		premiumAsset,
		writeFn,
		prepareFn: () =>
			Effect.runPromise(
				prepareWebDeploymentFx({
					environment: "dev",
					outputDirectory,
					publicationFile,
				}),
			),
		closeFn: () =>
			rm(root, {
				recursive: true,
				force: true,
			}),
	};
}
