import { execFile } from "node:child_process";
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, it } from "vitest";
import { z } from "zod";
import { prepareFixtureFn } from "./infra.test/prepareFixture";

const execFileFn = promisify(execFile);
const CallSchema = z.object({
	args: z.array(z.string()),
	env: z.record(z.string(), z.string()),
});
let root: string;
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), "serakki-preview-command-")));
	await prepareFixtureFn(root);
});
afterEach(() =>
	rm(root, {
		recursive: true,
		force: true,
	}),
);
const runFn = (env: NodeJS.ProcessEnv = {}) => {
	const child = execFileFn(
		"bash",
		[
			"Argcfile.sh",
			"preview-web",
		],
		{
			cwd: root,
			env: {
				...process.env,
				...env,
				SERAKKI_MISE_ACTIVE: "1",
				SERAKKI_INFRA_FIXTURE: root,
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
	"SERAKKI_PREMIUM_KEY",
	"SERAKKI_CATALOG_STORAGE",
	"SERAKKI_USER_DATA_KEY",
	"SERAKKI_USER_DATA_STORAGE",
];
const providerCredentialNames = [
	"S3_SECRET_ACCESS_KEY",
	"BUNNYNET_API_KEY",
	"NEON_API_KEY",
	"RESEND_API_KEY",
	"SERAKKI_AUTH_MAIL_KEY",
	"AWS_ACCESS_KEY_ID",
	"AWS_SECRET_ACCESS_KEY",
	"STRIPE_SECRET_KEY",
	"STRIPE_PUBLIC_KEY",
	"STRIPE_API_KEY",
	"STRIPE_ACCOUNT",
];
const credentialNames = [
	...runtimeCredentialNames,
	...providerCredentialNames,
];

it("builds before reading dev secrets and confines runtime credentials to migration and the local server", async () => {
	const result = await runFn(
		Object.fromEntries(
			credentialNames.map((name) => [
				name,
				`inherited-${name}`,
			]),
		),
	);
	const calls = await callsFn();
	const builds = calls.filter(
		(call) =>
			call.args[0] === "vite" || call.args[1] === "src/application-build/script/build.ts",
	);
	expect(builds).toHaveLength(2);
	const stateIndex = calls.findIndex((call) => call.args.includes("show"));
	for (const build of builds) {
		expect(calls.indexOf(build)).toBeLessThan(stateIndex);
		for (const name of credentialNames) expect(build.env[name]).toBeUndefined();
	}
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
		join(root, ".out/web-build/preview/client"),
		join(root, ".out/web-build/preview/server/index.mjs"),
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
	expect(JSON.parse(listener.env.SERAKKI_DEFAULT_GAME ?? "null")).toEqual({
		source: "https://premium.dev.example.test",
		projectId: "serakki",
	});
	expect(listener.env.SERAKKI_AUTH_SECRET).toBe("fixture-session-secret");
	expect(listener.env.SERAKKI_PREMIUM_KEY).toBe("fixture-premium-key");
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
	const migration = calls.find((call) => call.args[0] === "migration");
	expect(migration?.env.DATABASE_URL).toBe(listener.env.DATABASE_URL);
	if (migration === undefined) throw new Error("Missing preview migration.");
	expect(calls.indexOf(migration)).toBeLessThan(calls.indexOf(listener));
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
		"_web_preview_run",
	]);
	for (const call of portless) {
		for (const name of credentialNames) expect(call.env[name]).toBeUndefined();
	}
	for (const call of [
		migration,
		listener,
	]) {
		for (const name of providerCredentialNames) expect(call?.env[name]).toBeUndefined();
	}
	for (const secret of [
		"database-secret",
		"s3-secret",
		"fixture-user-data-key",
		"fixture-user-data-secret",
		"fixture-session-secret",
		"fixture-premium-key",
		"readonly-key",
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

it("refuses missing deployed account storage before migrations or listening instead of inheriting it", async () => {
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
	"app",
	"migration",
])("does not read dev state or launch Portless after a failed %s build", async (target) => {
	await expect(
		runFn({
			FAIL_WEB_BUILD: target,
		}),
	).rejects.toThrow();
	expect(
		(await callsFn()).some(
			(call) =>
				call.args.includes("show") ||
				call.args.includes("proxy") ||
				call.args.includes("--name"),
		),
	).toBe(false);
});

it("never opens the listener after a failed migration", async () => {
	await expect(
		runFn({
			FAIL_LOCAL_MIGRATION: "1",
		}),
	).rejects.toMatchObject({
		code: 17,
	});
	const calls = await callsFn();
	expect(calls.some((call) => call.args[0] === "migration")).toBe(true);
	expect(calls.some((call) => call.args[0] === "srvx")).toBe(false);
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
