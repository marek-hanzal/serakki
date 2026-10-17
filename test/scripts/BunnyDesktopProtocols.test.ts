import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { z } from "zod";

const execFileFn = promisify(execFile);
const providerAvailable = existsSync(
	"infra/app/.terraform/providers/registry.terraform.io/bunnyway/bunnynet/0.19.1",
);
const EventSchema = z.looseObject({
	type: z.string(),
	test_summary: z
		.object({
			status: z.string(),
			passed: z.number(),
			failed: z.number(),
		})
		.optional(),
});

it.skipIf(!providerAvailable)(
	"blocks only the exact desktop URLs before cloud forwarding in the native Terraform graph",
	async () => {
		const repository = resolve(".");
		const directory = await mkdtemp(join(tmpdir(), "serakki-desktop-edge-"));
		const module = join(directory, "app");
		try {
			await mkdir(module);
			await Promise.all([
				copyFile(join(repository, "infra/app/storage.tf"), join(module, "storage.tf")),
				copyFile(
					join(repository, "infra/app/.terraform.lock.hcl"),
					join(module, ".terraform.lock.hcl"),
				),
				copyFile(
					join(import.meta.dirname, "BunnyDesktopProtocols.test/fixture.tf"),
					join(module, "fixture.tf"),
				),
				copyFile(
					join(import.meta.dirname, "BunnyDesktopProtocols.test/desktop.tftest.hcl"),
					join(module, "desktop.tftest.hcl"),
				),
				writeFile(
					join(directory, "workspace.json"),
					JSON.stringify({
						dev: {},
					}),
				),
			]);
			const configuration = join(directory, "providers.tfrc");
			await writeFile(
				configuration,
				`provider_installation {
  filesystem_mirror {
    path = ${JSON.stringify(join(repository, "infra/app/.terraform/providers"))}
  }
}`,
			);
			const options = {
				env: {
					PATH: process.env.PATH,
					HOME: process.env.HOME,
					TF_CLI_CONFIG_FILE: configuration,
					TF_IN_AUTOMATION: "1",
					CHECKPOINT_DISABLE: "1",
				},
				maxBuffer: 4 * 1024 * 1024,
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
				options,
			);
			await execFileFn(
				"terraform",
				[
					`-chdir=${module}`,
					"workspace",
					"new",
					"dev",
				],
				options,
			);
			const result = await execFileFn(
				"terraform",
				[
					`-chdir=${module}`,
					"test",
					"-json",
				],
				options,
			).catch((cause: unknown) => {
				throw new Error(
					cause !== null && typeof cause === "object" && "stdout" in cause
						? String(cause.stdout)
						: String(cause),
				);
			});
			const events = result.stdout
				.trim()
				.split("\n")
				.map((line) => EventSchema.parse(JSON.parse(line)));
			expect(events.find((event) => event.type === "test_summary")?.test_summary).toEqual({
				status: "pass",
				passed: 1,
				failed: 0,
			});
		} finally {
			await rm(directory, {
				recursive: true,
				force: true,
			});
		}
	},
	30_000,
);
