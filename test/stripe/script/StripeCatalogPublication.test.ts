import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { z } from "zod";

const execFileFn = promisify(execFile);
const nativeProvidersAvailable = [
	"stripe/stripe/0.3.0",
	"marek-hanzal/script/0.2.0",
	"marek-hanzal/s3sync/0.1.3",
	"bunnyway/bunnynet/0.19.1",
].every((provider) =>
	existsSync(`infra/app/.terraform/providers/registry.terraform.io/${provider}`),
);
const eventSchema = z.looseObject({
	type: z.string(),
	test_plan: z
		.looseObject({
			resource_changes: z.array(z.unknown()),
		})
		.optional(),
	test_summary: z
		.looseObject({
			status: z.string(),
			passed: z.number(),
		})
		.optional(),
	diagnostic: z.unknown().optional(),
});

it.skipIf(!nativeProvidersAvailable)(
	"publishes both editions with scoped named discounts and switches the automatic offer without changing ownership IDs",
	async () => {
		const repository = resolve(".");
		const directory = await mkdtemp(join(tmpdir(), "serakki-stripe-publication-"));
		const module = join(directory, "app");
		try {
			await mkdir(module);
			await Promise.all([
				copyFile(join(repository, "infra/app/stripe.tf"), join(module, "stripe.tf")),
				copyFile(join(repository, "infra/app/catalog.tf"), join(module, "catalog.tf")),
				copyFile(join(repository, "infra/app/storage.tf"), join(module, "storage.tf")),
				copyFile(
					join(repository, "infra/app/stripe-catalog.mjs"),
					join(module, "stripe-catalog.mjs"),
				),
				copyFile(
					join(repository, "infra/app/.terraform.lock.hcl"),
					join(module, ".terraform.lock.hcl"),
				),
				copyFile(
					join(import.meta.dirname, "StripeCatalogPublication.test/fixture.tf"),
					join(module, "fixture.tf"),
				),
				copyFile(
					join(import.meta.dirname, "StripeCatalogPublication.test/catalog.tftest.hcl"),
					join(module, "catalog.tftest.hcl"),
				),
			]);
			await copyFile(join(repository, "infra/stripe.json"), join(directory, "stripe.json"));
			await writeFile(
				join(directory, "workspace.json"),
				JSON.stringify({
					dev: {},
				}),
			);
			const configuration = join(directory, "providers.tfrc");
			await writeFile(
				configuration,
				`provider_installation {
  filesystem_mirror {
    path = ${JSON.stringify(join(repository, "infra/app/.terraform/providers"))}
  }
}`,
			);
			const environment = {
				PATH: process.env.PATH,
				HOME: process.env.HOME,
				TF_CLI_CONFIG_FILE: configuration,
				TF_IN_AUTOMATION: "1",
				CHECKPOINT_DISABLE: "1",
			};
			await execFileFn(
				"terraform",
				[
					`-chdir=${module}`,
					"init",
					"-backend=false",
					"-input=false",
					"-no-color",
				],
				{
					env: environment,
				},
			);
			await execFileFn(
				"terraform",
				[
					`-chdir=${module}`,
					"workspace",
					"new",
					"dev",
				],
				{
					env: environment,
				},
			);
			const testOfferFn = (file?: string) =>
				execFileFn(
					"terraform",
					[
						`-chdir=${module}`,
						"test",
						"-verbose",
						"-json",
						...(file === undefined
							? []
							: [
									`-filter=${file}`,
								]),
					],
					{
						env: environment,
						maxBuffer: 16 * 1024 * 1024,
					},
				).catch((error: unknown) => {
					const details =
						error !== null && typeof error === "object" && "stdout" in error
							? String(error.stdout)
									.trim()
									.split("\n")
									.map((line) => eventSchema.parse(JSON.parse(line)))
									.filter(
										(event) =>
											event.type === "diagnostic" &&
											event["@level"] === "error",
									)
							: error;
					throw new Error(JSON.stringify(details));
				});
			const result = await testOfferFn();
			const events = result.stdout
				.trim()
				.split("\n")
				.map((line) => eventSchema.parse(JSON.parse(line)));
			const plan = events.find((event) => event.type === "test_plan")?.test_plan;
			expect(plan).toBeDefined();
			expect(plan?.resource_changes).toContainEqual(
				expect.objectContaining({
					address: "data.script_output.stripe_catalog",
					action_reason: "read_because_config_unknown",
					change: expect.objectContaining({
						actions: [
							"read",
						],
					}),
				}),
			);
			expect(
				events.find((event) => event.type === "test_summary")?.test_summary,
			).toMatchObject({
				status: "pass",
				passed: 5,
			});
			const source = z
				.looseObject({
					products: z.looseObject({
						serakki: z.looseObject({
							prices: z.record(z.string(), z.unknown()),
						}),
					}),
				})
				.parse(JSON.parse(await readFile(join(directory, "stripe.json"), "utf8")));
			const writeOfferFn = async (offer: Readonly<Record<string, unknown>>) =>
				writeFile(
					join(directory, "stripe.json"),
					JSON.stringify({
						...source,
						products: {
							...source.products,
							retired: {
								stage: "released",
								name: "Retired content",
								description: "An inactive offer.",
								active: false,
								features: [],
								tax_code: "txcd_10201000",
								prices: {},
								discounts: {},
								discount: null,
								metadata: {
									license: "retired",
									type: "premium",
									kind: "serapack",
									pack: "retired",
								},
							},
							serakki: {
								...source.products.serakki,
								...offer,
							},
						},
					}),
				);
			for (const discount of [
				"early-access",
				null,
			]) {
				await writeOfferFn({
					discount,
				});
				await testOfferFn("catalog.tftest.hcl");
			}
			for (const stage of [
				"early-access",
				"released",
			]) {
				await writeOfferFn({
					stage,
				});
				await testOfferFn("catalog.tftest.hcl");
			}
			// Currency amounts stay independently configured; switching a promotion never replaces base Prices.
			await writeOfferFn({
				prices: {
					eur: 900,
					usd: 1100,
				},
			});
			await testOfferFn("catalog.tftest.hcl");
			await writeFile(
				join(module, "invalid-offer.tftest.hcl"),
				`mock_provider "stripe" {}
variables { stripe = "unused-mock-key" }
run "invalid_offer" {
  command = plan
  plan_options { target = [stripe_product.license["serakki"]] }
  expect_failures = [stripe_product.license["serakki"]]
}
`,
			);
			for (const prices of [
				{
					eur: 0,
				},
				{
					eur: null,
					usd: 0,
				},
				{
					eur: "0",
					usd: 0,
				},
				{
					eur: -1,
					usd: 0,
				},
				{
					eur: 0.5,
					usd: 0,
				},
			]) {
				await writeOfferFn({
					prices,
				});
				await testOfferFn("invalid-offer.tftest.hcl");
			}
			for (const offer of [
				{
					discount: "missing",
				},
				{
					discounts: {
						"early-birds": {
							name: "Early Birds",
							percent: "75",
						},
					},
				},
				{
					discounts: {
						"early-birds": {
							name: "Early Birds",
							percent: 0,
						},
					},
				},
				{
					discounts: {
						"early-birds": {
							name: "Early Birds",
							percent: 101,
						},
					},
				},
				{
					discounts: {
						"early-birds": {
							name: "",
							percent: 75,
						},
					},
				},
			]) {
				await writeOfferFn(offer);
				await testOfferFn("invalid-offer.tftest.hcl");
			}
		} finally {
			await rm(directory, {
				recursive: true,
				force: true,
			});
		}
	},
	120_000,
);
