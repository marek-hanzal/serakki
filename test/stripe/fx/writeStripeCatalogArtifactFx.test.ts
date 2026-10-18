import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { writeStripeCatalogArtifactFx } from "~/stripe/fx/writeStripeCatalogArtifactFx";

let directory: string | undefined;
afterEach(async () => {
	if (directory)
		await rm(directory, {
			recursive: true,
			force: true,
		});
	directory = undefined;
});

it("publishes only admitted public DTO bytes with their exact S3 body checksum", async () => {
	directory = await mkdtemp(join(tmpdir(), "serakki-stripe-catalog-"));
	const output = join(directory, "catalog", "stripe.json");
	const products = [
		{
			id: "prod_game",
			license: "game",
			name: "Game",
			prices: [
				{
					id: "price_eur",
					currency: "eur",
					amount: 0,
				},
				{
					id: "price_usd",
					currency: "usd",
					amount: 0,
				},
			],
			description: "The game.",
			type: "premium",
			kind: "serapack",
			pack: "game",
		},
		{
			id: "prod_studio",
			license: "studio",
			name: "Studio",
			prices: [],
			type: "premium",
			kind: "service",
		},
	];
	const first = await Effect.runPromise(
		writeStripeCatalogArtifactFx({
			output,
			products,
		}),
	);
	const body = await readFile(output, "utf8");
	expect(JSON.parse(body)).toEqual(products);
	expect(first.sha256).toBe(createHash("sha256").update(body).digest("hex"));
	await rm(output);
	expect(
		await Effect.runPromise(
			writeStripeCatalogArtifactFx({
				output,
				products,
			}),
		),
	).toEqual(first);
	expect(await readFile(output, "utf8")).toBe(body);
});

it("rejects native or private Stripe fields before replacing the last admitted artifact", async () => {
	directory = await mkdtemp(join(tmpdir(), "serakki-stripe-catalog-"));
	const output = join(directory, "stripe.json");
	await Effect.runPromise(
		writeStripeCatalogArtifactFx({
			output,
			products: [],
		}),
	);
	await expect(
		Effect.runPromise(
			writeStripeCatalogArtifactFx({
				output,
				products: [
					{
						id: "prod_studio",
						license: "studio",
						name: "Studio",
						prices: [],
						type: "premium",
						kind: "service",
						metadata: {
							secret: "must-not-publish",
						},
					},
				],
			}),
		),
	).rejects.toThrow();
	expect(await readFile(output, "utf8")).toBe("[]");
});

it("rejects incomplete published prices instead of turning an omitted amount or currency into a free offer", async () => {
	directory = await mkdtemp(join(tmpdir(), "serakki-stripe-prices-"));
	const output = join(directory, "stripe.json");
	await Effect.runPromise(
		writeStripeCatalogArtifactFx({
			output,
			products: [],
		}),
	);
	for (const prices of [
		[
			{
				id: "price_eur",
				currency: "eur",
			},
			{
				id: "price_usd",
				currency: "usd",
				amount: 0,
			},
		],
		[
			{
				id: "price_eur",
				currency: "eur",
				amount: 0,
			},
		],
	]) {
		await expect(
			Effect.runPromise(
				writeStripeCatalogArtifactFx({
					output,
					products: [
						{
							id: "prod_game",
							license: "game",
							name: "Game",
							type: "public",
							kind: "serapack",
							pack: "game",
							prices,
						},
					],
				}),
			),
		).rejects.toThrow();
		expect(await readFile(output, "utf8")).toBe("[]");
	}
});
