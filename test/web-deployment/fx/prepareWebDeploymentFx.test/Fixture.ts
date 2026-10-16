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
	await writeFn("application/index.html", "<html>Serakki</html>");
	await writeFn("application/_shell.html", "<html>Serakki shell</html>");
	await writeFn("application/assets/main.js", "console.log('Serakki');");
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
	}
	await writeFn(`public/${publicProject}/pack.json`, manifestFn("project %A", publicBody));
	await writeFn(`public/${publicAsset}`, publicBody);
	await writeFn(`premium/${premiumProject}/pack.json`, manifestFn(premiumProject, premiumBody));
	await writeFn(`premium/${premiumAsset}`, premiumBody);
	await writeFn(
		"website/site/website-project/pack.json",
		manifestFn("website-project", "website media"),
	);
	await writeFn(
		`website/site/website-project/assets/${checksumFn("website media")}.avif`,
		"website media",
	);
	await writeFn("api/index.mjs", "export default { fetch() {} }; ");
	await writeFn("migration/migrate.mjs", "console.log('migration');");
	return {
		outputDirectory,
		publicProject,
		premiumProject,
		publicBody,
		premiumBody,
		publicAsset,
		premiumAsset,
		writeFn,
		prepareFn: (environment = "dev", sourceDirectory = root) =>
			Effect.runPromise(
				prepareWebDeploymentFx({
					environment,
					sourceDirectory,
					directories: {
						application: join(outputDirectory, "application"),
						website: join(outputDirectory, "website"),
						public: join(outputDirectory, "public"),
						premium: join(outputDirectory, "premium"),
						community: join(outputDirectory, "community"),
					},
					programs: {
						api: join(outputDirectory, "api/index.mjs"),
						migration: join(outputDirectory, "migration/migrate.mjs"),
					},
				}),
			),
		closeFn: () =>
			rm(root, {
				recursive: true,
				force: true,
			}),
	};
}
