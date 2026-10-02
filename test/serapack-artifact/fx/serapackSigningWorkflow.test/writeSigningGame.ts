import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { GameProjectJsonSchema } from "~/game-config-source/schema/GameProjectJsonSchema";
import { createTestWebpBytes } from "~test/serapack-support/fn/createTestWebpBytes";

export const writeSigningGame = async (root: string) => {
	const gameDirectory = join(root, "game");
	await mkdir(join(gameDirectory, "artwork"), {
		recursive: true,
	});
	await mkdir(join(gameDirectory, "image"), {
		recursive: true,
	});
	await mkdir(join(gameDirectory, "items"), {
		recursive: true,
	});
	await writeFile(
		join(gameDirectory, "project.json"),
		`${JSON.stringify({
			serakki: SerakkiAppVersion,
			revision: 1,
		})}\n`,
	);
	await writeFile(
		join(gameDirectory, "schema.json"),
		`${JSON.stringify(GameProjectJsonSchema)}\n`,
	);
	await writeFile(
		join(gameDirectory, "game.json"),
		`${JSON.stringify({
			$schema: "./schema.json",
			version: {
				major: 1,
				minor: 0,
			},
			meta: {
				runtime: "mini",
				id: "game:signing-workflow",
				title: "Signing workflow",
				board: {
					width: 2,
					height: 2,
				},
			},
			resources: {
				hero: "hero",
			},
			templates: [
				{
					uid: "initial",
					title: "Initial",
					width: 2,
					height: 2,
					board: [],
				},
			],
			start: {
				currentSpace: 0,
				spaces: [
					{
						space: 0,
						templateUid: "initial",
					},
				],
			},
		})}\n`,
	);
	await writeFile(
		join(gameDirectory, "items", "item.json"),
		`${JSON.stringify({
			$schema: "../schema.json",
			item: {
				maxQueueSize: 1,
				lines: [],

				uid: "item",

				title: "Item",
				description: "Signing fixture item.",
				artwork: {
					scale: 0.8,
					default: [
						"item",
					],
				},
			},
		})}\n`,
	);
	await writeFile(join(gameDirectory, "artwork", "item.webp"), createTestWebpBytes());
	await writeFile(join(gameDirectory, "image", "hero.webp"), createTestWebpBytes());
	await writeFile(
		join(gameDirectory, "artwork", "item.json"),
		JSON.stringify({
			title: "Item",
		}),
	);
	await writeFile(
		join(gameDirectory, "image", "hero.json"),
		JSON.stringify({
			title: "Hero",
		}),
	);
	return gameDirectory;
};
