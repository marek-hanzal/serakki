import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it } from "vitest";
import { z } from "zod";
import { fixtureIdentityFn, prepareFixtureFn } from "./infra.test/prepareFixture";

const execFileFn = promisify(execFile);
const CallSchema = z.object({
	args: z.array(z.string()),
	env: z.record(z.string(), z.string()),
});
let root: string;
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-preview-command-")));
	await prepareFixtureFn(root);
	await mkdir(join(root, ".out/web-build/client"), {
		recursive: true,
	});
	await mkdir(join(root, ".out/web-build/server"), {
		recursive: true,
	});
	await writeFile(join(root, ".out/web-build/client/index.html"), "prepared landing");
	await writeFile(join(root, ".out/web-build/client/_shell.html"), "prepared app shell");
	await writeFile(join(root, ".out/web-build/server/index.mjs"), "prepared server");
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
	await rm(`${root}-config`, {
		recursive: true,
		force: true,
	});
});
const runFn = (env: NodeJS.ProcessEnv = {}, command: "preview-web" | "dev-web" = "preview-web") => {
	const child = execFileFn(
		"bash",
		[
			"Argcfile.sh",
			command,
		],
		{
			cwd: root,
			env: {
				...process.env,
				...env,
				SERAKKI_MISE_ACTIVE: "1",
				SERAKKI_INFRA_FIXTURE: root,
				SOPS_AGE_KEY_FILE: undefined,
				XDG_CONFIG_HOME: `${root}-config`,
				PATH: `${join(root, "bin")}${delimiter}${process.env.PATH}`,
			},
		},
	);
	child.child.stdin?.end();
	return child;
};
const callsFn = async () =>
	(await readFile(join(root, "calls.jsonl"), "utf8"))
		.split("\n")
		.filter(Boolean)
		.map((line) => CallSchema.parse(JSON.parse(line)));

const runtimeCredentialNames = [
	"DATABASE_URL",
	"SERAKKI_AUTH_SECRET",
	"SERAKKI_AUTH_MAIL_KEY",
	"SERAKKI_PREMIUM_KEY",
	"SERAKKI_CATALOG_STORAGE",
	"SERAKKI_CATALOG_PUBLICATION_STORAGE",
	"SERAKKI_USER_DATA_KEY",
	"SERAKKI_USER_DATA_STORAGE",
	"STRIPE_API_KEY",
	"STRIPE_PUBLIC_KEY",
	"SERAKKI_STRIPE_OFFERS",
];
const providerCredentialNames = [
	"S3_SECRET_ACCESS_KEY",
	"BUNNYNET_API_KEY",
	"NEON_API_KEY",
	"RESEND_API_KEY",
	"AWS_ACCESS_KEY_ID",
	"AWS_SECRET_ACCESS_KEY",
	"STRIPE_SECRET_KEY",
	"STRIPE_ACCOUNT",
	"TF_VAR_stripe",
	"TF_VAR_stripe_public",
];
const credentialNames = [
	...runtimeCredentialNames,
	...providerCredentialNames,
];

it("runs the prepared application without building or migrating and confines credentials to its server", async () => {
	const result = await runFn({
		...Object.fromEntries(
			credentialNames.map((name) => [
				name,
				`inherited-${name}`,
			]),
		),
		TF_WORKSPACE: "prod",
	});
	const calls = await callsFn();
	expect(
		calls.some(
			(call) =>
				call.args[0] === "vite" || call.args[0] === "tsx" || call.args[0] === "migration",
		),
	).toBe(false);
	const stateRead = calls.find((call) => call.args.includes("show"));
	expect(stateRead).toBeDefined();
	expect(stateRead?.env.TF_WORKSPACE).toBe("dev");
	expect(stateRead?.env.AWS_ACCESS_KEY_ID).toBe("fixture-state");
	const sopsCalls = (await readFile(join(root, "sops-calls.jsonl"), "utf8"))
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line));
	expect(sopsCalls.map((call) => call.file)).toEqual([
		"infra/secrets.dev.enc.json",
	]);
	expect(sopsCalls.map((call) => call.key_file)).toEqual([
		fixtureIdentityFn(root),
	]);
	for (const name of [
		"STRIPE_API_KEY",
		"STRIPE_PUBLIC_KEY",
		"STRIPE_SECRET_KEY",
		"STRIPE_ACCOUNT",
	])
		expect(stateRead?.env[name]).toBeUndefined();
	const listener = calls.find((call) => call.args[0] === "srvx");
	if (listener === undefined) throw new Error("Missing local preview listener.");
	expect(listener.args).toEqual([
		"srvx",
		"--prod",
		"--host",
		"127.0.0.1",
		"--port",
		"4567",
		"--static",
		join(root, ".out/web-build/client"),
		join(root, ".out/web-build/server/index.mjs"),
	]);
	expect(listener.env.DATABASE_URL).toBe(
		"postgresql://fixture:database-secret@dev.example.test/app",
	);
	expect(listener.env.SERAKKI_USER_DATA_ORIGIN).toBe("https://user.dev.example.test");
	expect(listener.env.SERAKKI_USER_DATA_KEY).toBe("fixture-user-data-key");
	expect(JSON.parse(listener.env.SERAKKI_USER_DATA_STORAGE ?? "null")).toEqual({
		endpoint: "https://de-s3.storage.bunnycdn.com",
		region: "de",
		bucket: "fixture-dev-user",
		accessKeyId: "fixture-dev-user",
		secretAccessKey: "fixture-user-data-secret",
	});
	expect(listener.env.SERAKKI_AUTH_SECRET).toBe("fixture-session-secret");
	expect(listener.env.SERAKKI_AUTH_MAIL_KEY).toBe("synthetic-mail-key");
	expect(listener.env.STRIPE_API_KEY).toBe("fixture-runtime-stripe-key");
	expect(listener.env.STRIPE_PUBLIC_KEY).toBe("pk_test_fixture");
	expect(listener.env.SERAKKI_STRIPE_OFFERS).toBe("fixture-checkout-offers");
	expect(listener.env.SERAKKI_PREMIUM_KEY).toBe("fixture-premium-key");
	expect(listener.env.SERAKKI_CATALOG_PUBLICATION_STORAGE).toBe("fixture-catalog-write-bindings");
	expect(listener.env.APP_ENV).toBe("dev");
	expect(listener.env.SERAKKI_HOST).toBe("cloud");
	expect(listener.env.SERAKKI_APP_ORIGIN).toBe("https://serakki.localhost:1355");
	expect(listener.env.SERAKKI_PUBLIC_ORIGIN).toBe("https://public.dev.example.test");
	expect(JSON.parse(listener.env.SERAKKI_CATALOG_STORAGE ?? "null")).toEqual(
		[
			"public",
			"premium",
			"community",
		].map((channel) => ({
			url: `https://${channel}.dev.example.test`,
			endpoint: "https://de-s3.storage.bunnycdn.com",
			region: "de",
			bucket: `fixture-dev-${channel}`,
			key: `fixture-${channel}-readonly-key`,
		})),
	);
	const portless = calls.filter((call) => call.args[0] === "portless");
	expect(portless.map((call) => call.args.slice(1))).toContainEqual([
		"proxy",
		"start",
		"--https",
		"--port",
		"1355",
	]);
	expect(portless.at(-1)?.args).toEqual([
		"portless",
		"--name",
		"serakki",
		"--",
		"bash",
		"-c",
		"_web_local_run",
	]);
	for (const call of portless) {
		for (const name of credentialNames) expect(call.env[name]).toBeUndefined();
	}
	for (const name of providerCredentialNames) expect(listener.env[name]).toBeUndefined();
	for (const secret of [
		"database-secret",
		"s3-secret",
		"fixture-user-data-key",
		"fixture-user-data-secret",
		"fixture-session-secret",
		"fixture-premium-key",
		"fixture-runtime-stripe-key",
		"readonly-key",
		"fixture-catalog-write-bindings",
		"inherited-",
	])
		expect(result.stdout + result.stderr).not.toContain(secret);
	expect(
		calls.some(
			(call) =>
				call.args.includes("apply") ||
				call.args.includes("activate") ||
				call.args.includes("stop"),
		),
	).toBe(false);
});

it("serves current source without an application build and keeps runtime credentials out of asset preparation and the proxy", async () => {
	await rm(join(root, ".out/web-build"), {
		recursive: true,
		force: true,
	});
	await runFn(
		Object.fromEntries(
			credentialNames.map((name) => [
				name,
				`inherited-${name}`,
			]),
		),
		"dev-web",
	);
	const calls = await callsFn();
	const preparation = calls.find((call) => call.args.includes("src/site-build/main.ts"));
	const listener = calls.find((call) => call.args[0] === "vite");
	expect(preparation).toBeDefined();
	if (listener === undefined) throw new Error("Missing source development server.");
	expect(listener.args).toEqual([
		"vite",
		"--host",
		"127.0.0.1",
		"--port",
		"4567",
		"--strictPort",
	]);
	expect(listener.env.DATABASE_URL).toBe(
		"postgresql://fixture:database-secret@dev.example.test/app",
	);
	expect(listener.env.SERAKKI_AUTH_SECRET).toBe("fixture-session-secret");
	expect(listener.env.SERAKKI_AUTH_MAIL_KEY).toBe("synthetic-mail-key");
	expect(listener.env.STRIPE_API_KEY).toBe("fixture-runtime-stripe-key");
	expect(listener.env.SERAKKI_HOST).toBe("cloud");
	expect(listener.env.SERAKKI_APP_ORIGIN).toBe("https://serakki.localhost:1355");
	for (const call of [
		preparation,
		...calls.filter((call) => call.args[0] === "portless"),
	]) {
		for (const name of credentialNames) expect(call?.env[name]).toBeUndefined();
	}
	for (const name of providerCredentialNames) expect(listener.env[name]).toBeUndefined();
	expect(
		calls.some((call) =>
			call.args.some((arg) =>
				[
					"srvx",
					"src/application-build/script/build.ts",
					"migration",
					"apply",
				].includes(arg),
			),
		),
	).toBe(false);
	await expect(readFile(join(root, ".out/web-build/server/index.mjs"))).rejects.toThrow();
});

it("refuses a missing dev secret file even when production credentials exist", async () => {
	await rm(join(root, "infra/secrets.dev.enc.json"));
	await expect(
		runFn({
			TF_WORKSPACE: "prod",
		}),
	).rejects.toThrow();
	expect(
		(await callsFn()).some((call) => call.args.includes("show") || call.args[0] === "srvx"),
	).toBe(false);
});

it("refuses missing deployed account storage before listening instead of inheriting it", async () => {
	await expect(
		runFn({
			MISSING_PREVIEW_STORAGE: "1",
			SERAKKI_USER_DATA_STORAGE: "inherited-storage",
		}),
	).rejects.toMatchObject({
		code: 1,
	});
	const calls = await callsFn();
	expect(calls.some((call) => call.args[0] === "migration" || call.args[0] === "srvx")).toBe(
		false,
	);
});

it.each([
	"server/index.mjs",
	"client/index.html",
	"client/_shell.html",
])("refuses missing prepared %s before reading dev state or starting a proxy", async (file) => {
	await rm(join(root, ".out/web-build", file));
	await expect(runFn()).rejects.toThrow("Run argc build-web first");
	expect(
		(await callsFn()).some(
			(call) =>
				call.args[0] === "sops" ||
				call.args[0] === "portless" ||
				call.args.includes("show"),
		),
	).toBe(false);
});

it("opens prepared bytes with no source or compiler and ignores any old migration runner", async () => {
	await rm(join(root, "bin/vite"));
	await rm(join(root, "bin/tsx"));
	await mkdir(join(root, ".out/web/preview/migration"), {
		recursive: true,
	});
	await writeFile(
		join(root, ".out/web/preview/migration/migrate.mjs"),
		'import { writeFileSync } from "node:fs"; writeFileSync("migration-executed", "unexpected SQL"); process.exit(31);',
	);
	await runFn();
	await expect(readFile(join(root, "migration-executed"))).rejects.toThrow();
	expect(await readFile(join(root, ".out/web-build/client/index.html"), "utf8")).toBe(
		"prepared landing",
	);
	expect(await readFile(join(root, ".out/web-build/server/index.mjs"), "utf8")).toBe(
		"prepared server",
	);
	expect((await callsFn()).at(-1)?.args[0]).toBe("srvx");
});

it("refuses a mismatched proxy origin before decrypting runtime secrets", async () => {
	await expect(
		runFn({
			FAIL_PREVIEW_ORIGIN: "1",
		}),
	).rejects.toThrow("different HTTPS/domain settings");
	expect(
		(await callsFn()).some(
			(call) => call.args.includes("show") || call.args.includes("--name"),
		),
	).toBe(false);
});

it("does not load dev secrets when Portless rejects the application route", async () => {
	await expect(
		runFn({
			FAIL_PREVIEW_START: "1",
		}),
	).rejects.toMatchObject({
		code: 17,
	});
	expect(
		(await callsFn()).some(
			(call) =>
				call.args.includes("show") ||
				call.args[0] === "migration" ||
				call.args[0] === "srvx",
		),
	).toBe(false);
});

it("preserves a failed local server exit through the Portless wrapper", async () => {
	await expect(
		runFn({
			FAIL_PREVIEW_SERVER: "1",
		}),
	).rejects.toMatchObject({
		code: 17,
	});
	expect((await callsFn()).at(-1)?.args[0]).toBe("srvx");
});
