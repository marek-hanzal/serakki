import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { z } from "zod";

const execFileFn = promisify(execFile);
const providers = "infra/app/.terraform/providers";
const available = [
	"marek-hanzal/script/0.2.0",
	"bunnyway/bunnynet/0.19.1",
].every((provider) => existsSync(`${providers}/registry.terraform.io/${provider}`));
const eventSchema = z.looseObject({
	type: z.string(),
	"@testrun": z.string().optional(),
	test_plan: z
		.looseObject({
			resource_changes: z.array(
				z.looseObject({
					address: z.string(),
					change: z.looseObject({
						actions: z.array(z.string()),
					}),
				}),
			),
			action_invocations: z
				.array(
					z.looseObject({
						address: z.string(),
						config_values: z.looseObject({
							url: z.string(),
							exact_path: z.boolean(),
						}),
					}),
				)
				.default([]),
		})
		.optional(),
});

it.skipIf(!available)(
	"pins each edition and reruns only changed downloads before their cache purge",
	async () => {
		const repository = resolve(".");
		const directory = await mkdtemp(join(tmpdir(), "serakki-download-publication-"));
		const module = join(directory, "infra/app");
		try {
			await mkdir(module, {
				recursive: true,
			});
			await mkdir(join(directory, "src/release-download/fx"), {
				recursive: true,
			});
			const source = "export const fixture = 1;\n";
			await writeFile(join(directory, "src/release-download/fx/fixture.ts"), source);
			await Promise.all([
				copyFile(join(repository, "infra/app/download.tf"), join(module, "download.tf")),
				copyFile(
					join(repository, "infra/app/.terraform.lock.hcl"),
					join(module, ".terraform.lock.hcl"),
				),
				...[
					"fixture.tf",
					"download.tftest.hcl",
				].map((name) =>
					copyFile(
						join(import.meta.dirname, "DownloadPublication.test", name),
						join(module, name),
					),
				),
			]);
			// Only script_run is real: it records the exact explicit environment, without remote calls.
			await writeFile(
				join(directory, "infra/downloads.mjs"),
				`import { appendFileSync } from "node:fs";
appendFileSync("calls.jsonl", JSON.stringify(process.env) + "\\n");\n`,
			);
			const configuration = join(directory, "providers.tfrc");
			await writeFile(
				configuration,
				`provider_installation { filesystem_mirror { path = ${JSON.stringify(join(repository, providers))} } }\n`,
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
			const result = await execFileFn(
				"terraform",
				[
					`-chdir=${module}`,
					"test",
					"-verbose",
					"-json",
				],
				{
					env: environment,
					maxBuffer: 16 * 1024 * 1024,
				},
			).catch((error: unknown) => {
				throw new Error(
					error !== null && typeof error === "object" && "stdout" in error
						? String(error.stdout)
						: String(error),
				);
			});
			const events = result.stdout
				.trim()
				.split("\n")
				.map((line) => eventSchema.parse(JSON.parse(line)));
			expect(events.find((event) => event.type === "test_summary")).toMatchObject({
				test_summary: {
					status: "pass",
					passed: 6,
				},
			});
			for (const run of [
				"unchanged",
				"settled",
			]) {
				const plan = events.find(
					(event) => event["@testrun"] === run && event.type === "test_plan",
				)?.test_plan;
				expect(plan).toBeDefined();
				expect(
					plan?.resource_changes.every(
						(resource) => resource.change.actions.join() === "no-op",
					),
				).toBe(true);
				expect(plan?.action_invocations).toEqual([]);
			}
			const plan = events.find(
				(event) => event["@testrun"] === "changed_public" && event.type === "test_plan",
			)?.test_plan;
			expect(plan).toBeDefined();
			const updates = plan?.resource_changes.filter(
				(resource) => resource.change.actions.join() !== "no-op",
			);
			expect(updates).toHaveLength(7);
			const script = updates?.find(
				(resource) => resource.address === 'script_run.downloads["public"]',
			);
			expect(script?.change.actions).toEqual([
				"update",
			]);
			const stateSchema = z.object({
				root_module: z.object({
					resources: z.array(
						z.looseObject({
							address: z.string(),
							values: z.unknown(),
						}),
					),
				}),
			});
			const states = events
				.filter((event) => event.type === "test_state")
				.map((event) => stateSchema.parse(event.test_state));
			const identity = z.object({
				id: z.string(),
			});
			const ids = states.map(
				(state) =>
					identity.parse(
						state.root_module.resources.find(
							(resource) => resource.address === 'script_run.downloads["public"]',
						)?.values,
					).id,
			);
			expect(ids).toHaveLength(3);
			expect(new Set(ids).size).toBe(1);
			expect(
				updates
					?.filter((resource) =>
						resource.address.startsWith("terraform_data.download_public_purge["),
					)
					.every((resource) => resource.change.actions.join() === "delete,create"),
			).toBe(true);
			expect(plan?.action_invocations).toHaveLength(6);
			expect(
				plan?.action_invocations.every(
					(action) =>
						action.address.startsWith(
							"action.bunnynet_url_cache_purge.download_public[",
						) &&
						action.config_values.exact_path &&
						action.config_values.url.startsWith(
							"https://fixture-public.b-cdn.net/download/serakki-mini-",
						),
				),
			).toBe(true);
			const calls = (await readFile(join(module, "calls.jsonl"), "utf8"))
				.trim()
				.split("\n")
				.map((line) => z.record(z.string(), z.string()).parse(JSON.parse(line)));
			expect(calls).toHaveLength(3);
			expect(
				calls
					.map(
						(call) =>
							z
								.array(
									z.object({
										id: z.number(),
									}),
								)
								.parse(JSON.parse(call.SERAKKI_DOWNLOAD_FILES ?? "[]"))[0]?.id,
					)
					.sort(),
			).toEqual([
				123,
				456,
				789,
			]);
			const revision = createHash("sha256")
				.update(createHash("sha256").update(source).digest("hex"))
				.digest("hex");
			expect(
				calls.every(
					(call) =>
						call.GH_TOKEN === "fixture-github-key" &&
						call.SERAKKI_DOWNLOAD_KEY === "fixture-storage-key" &&
						call.SERAKKI_DOWNLOAD_REVISION === revision,
				),
			).toBe(true);
		} finally {
			await rm(directory, {
				recursive: true,
				force: true,
			});
		}
	},
	120_000,
);
