import * as NodeServices from "@effect/platform-node/NodeServices";
import { Cause, Effect, Exit, Fiber } from "effect";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { signSerapackFileFx } from "~/serapack-artifact/fx/signSerapackFileFx";
import { createTestSerapack } from "~test/serapack-support/fx/createTestSerapack";

const boundary = vi.hoisted(() => {
	const state: {
		afterTruncateFn?: () => Promise<void>;
		beforeCloseFn?: () => Promise<void>;
		afterCloseFn?: () => void;
		closed: boolean;
		signFn: () => Promise<{
			synthetic: string;
		}>;
	} = {
		closed: false,
		signFn: async () => ({
			synthetic: "release-proof",
		}),
	};
	return state;
});

// Provenance suites own cryptographic trust; this suite keeps file handles and locks native.
vi.mock("sigstore", () => ({
	sign: () => boundary.signFn(),
}));
vi.mock("~/serapack-artifact/constant/SerapackDistributionChannel", () => ({
	SerapackDistributionChannel: {
		issuer: "https://issuer.example",
		subjectAlternativeName: /^https:\/\/example[.]com\/release$/,
	},
}));
vi.mock("~/serapack-artifact/fx/verifySerapackFileProvenanceFx", () => ({
	verifySerapackFileProvenanceFx: () =>
		Effect.succeed({
			type: "official",
		}),
}));
vi.mock("node:fs/promises", async (importOriginal) => {
	const actual = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...actual,
		open: async (...args: Parameters<typeof actual.open>) => {
			const file = await actual.open(...args);
			if (args[1] === "r+") {
				const truncateFn = file.truncate.bind(file);
				const closeFn = file.close.bind(file);
				file.truncate = async (...truncateArgs) => {
					await truncateFn(...truncateArgs);
					await boundary.afterTruncateFn?.();
				};
				file.close = async () => {
					await boundary.beforeCloseFn?.();
					await closeFn();
					boundary.closed = true;
					boundary.afterCloseFn?.();
				};
			}
			return file;
		},
	};
});

const createGateFn = () => {
	let releaseFn!: () => void;
	const promise = new Promise<void>((resolveFn) => {
		releaseFn = resolveFn;
	});
	return {
		promise,
		releaseFn,
	};
};

let root = "";
let serapackPath = "";
let lock = "";
let unsigned: Uint8Array;
const proof = Buffer.from(
	JSON.stringify({
		synthetic: "release-proof",
	}),
);

beforeEach(async () => {
	boundary.afterTruncateFn = undefined;
	boundary.beforeCloseFn = undefined;
	boundary.afterCloseFn = undefined;
	boundary.closed = false;
	boundary.signFn = async () => ({
		synthetic: "release-proof",
	});
	root = await mkdtemp(join(tmpdir(), "serakki-signing-settlement-"));
	serapackPath = join(root, "game.serapack");
	lock = join(root, ".game.serapack.lock");
	unsigned = createTestSerapack();
	await writeFile(
		serapackPath,
		Buffer.concat([
			unsigned,
			Buffer.from("previous proof that must be fully replaced"),
		]),
	);
});

afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

describe("native Serapack signing settlement", () => {
	it("holds interruption and the artifact lock until accepted proof writes and close settle", async () => {
		const truncated = createGateFn();
		const append = createGateFn();
		const closing = createGateFn();
		const close = createGateFn();
		const closed = createGateFn();
		boundary.afterCloseFn = closed.releaseFn;
		boundary.afterTruncateFn = async () => {
			truncated.releaseFn();
			await append.promise;
		};
		boundary.beforeCloseFn = async () => {
			closing.releaseFn();
			await close.promise;
		};
		const filesystemWrite = await Effect.runPromise(
			createFilesystemWriteFx().pipe(Effect.provide(NodeServices.layer)),
		);
		const signing = Effect.runFork(
			signSerapackFileFx({
				serapackPath,
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		await truncated.promise;
		expect(await readFile(serapackPath)).toEqual(Buffer.from(unsigned));
		let interruptionSettled = false;
		const interrupted = Effect.runPromise(Fiber.interrupt(signing)).then(() => {
			interruptionSettled = true;
			return readFile(serapackPath);
		});
		let contenderEntered = false;
		let contenderSawClosed = false;
		const contender = Effect.runPromise(
			filesystemWrite.withLockFx(
				lock,
				Effect.sync(() => {
					contenderEntered = true;
					contenderSawClosed = boundary.closed;
				}),
			),
		).then(() => readFile(serapackPath));
		const expected = Buffer.concat([
			unsigned,
			proof,
		]);
		try {
			// A native lock contender retries every 500 ms; let it try again while append is gated.
			await new Promise<void>((resolveFn) => setTimeout(resolveFn, 650));
			expect(interruptionSettled).toBe(false);
			expect(contenderEntered).toBe(false);
			append.releaseFn();
			await closing.promise;
			expect(await readFile(serapackPath)).toEqual(expected);
			await new Promise<void>((resolveFn) => setTimeout(resolveFn, 650));
			expect(interruptionSettled).toBe(false);
			expect(contenderEntered).toBe(false);
			expect(boundary.closed).toBe(false);
		} finally {
			append.releaseFn();
			close.releaseFn();
			await Promise.all([
				interrupted,
				contender,
				closed.promise,
			]);
		}
		expect(boundary.closed).toBe(true);
		expect(contenderSawClosed).toBe(true);
		expect(await interrupted).toEqual(expected);
		expect(await contender).toEqual(expected);
		expect(await readFile(serapackPath)).toEqual(expected);
		const result = await Effect.runPromise(Fiber.await(signing));
		expect(Exit.isFailure(result) && Cause.hasInterruptsOnly(result.cause)).toBe(true);
	});

	it("interrupts network signing before accepting a native proof write", async () => {
		const started = createGateFn();
		const signed = createGateFn();
		boundary.signFn = async () => {
			started.releaseFn();
			await signed.promise;
			return {
				synthetic: "release-proof",
			};
		};
		const before = await readFile(serapackPath);
		const signing = Effect.runFork(
			signSerapackFileFx({
				serapackPath,
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		await started.promise;
		const interrupted = Effect.runPromise(Fiber.interrupt(signing));
		try {
			expect(
				await Promise.race([
					interrupted.then(() => true),
					new Promise<false>((resolveFn) => setTimeout(() => resolveFn(false), 650)),
				]),
			).toBe(true);
			const filesystemWrite = await Effect.runPromise(
				createFilesystemWriteFx().pipe(Effect.provide(NodeServices.layer)),
			);
			await Effect.runPromise(filesystemWrite.withLockFx(lock, Effect.void));
			expect(await readFile(serapackPath)).toEqual(before);
			expect(boundary.closed).toBe(false);
		} finally {
			signed.releaseFn();
			await interrupted;
		}
		await new Promise<void>((resolveFn) => setImmediate(resolveFn));
		expect(await readFile(serapackPath)).toEqual(before);
	});
});
