import { createHash } from "node:crypto";
import {
	GetObjectCommand,
	ListObjectsV2Command,
	PutObjectCommand,
	S3Client,
	S3ServiceException,
} from "@aws-sdk/client-s3";
import { Effect } from "effect";
import { Kysely, PostgresDialect } from "kysely";
import { Pool } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import type { Database } from "~/database/type/Database";
import { createPurchaseContractsFx } from "~/purchase-contract/fx/createPurchaseContractsFx";
import { PurchaseContractDocuments } from "~/purchase-contract/constant/PurchaseContractDocuments";

afterEach(() => vi.restoreAllMocks());

// This proof exercises private object publication/recovery, not PostgreSQL locking.
it("recovers a failed receipt publication without replacing the original contract and isolates its owner", async () => {
	const user = "owner";
	const draft = {
		customer: "cus_owner",
		session: "cs_order",
		license: "serakki",
		name: "Serakki",
		description: "Game and Studio",
		subtotal: 2400,
		discount: 0,
		promotion: null,
		consent: "I request immediate delivery.",
		termsUrl: "https://example.test/legal/terms",
		licenseUrl: "https://example.test/legal/license",
	};
	const order = {
		id: draft.session,
		customer: draft.customer,
		at: 1792692000,
		email: "buyer@example.test",
		currency: "eur",
		subtotal: 2400,
		discount: 0,
		tax: 504,
		total: 2904,
		consent: "accepted" as const,
		consentHash: createHash("sha256").update(draft.consent).digest("hex"),
		documents: PurchaseContractDocuments.hash,
	};
	const root = `contracts/${user}/${draft.session}/`;
	const objects = new Map<string, string>([
		[
			`${root}draft.json`,
			JSON.stringify({
				draft,
				documents: PurchaseContractDocuments,
			}),
		],
	]);
	const written: string[] = [];
	let failReceipt = true;
	vi.spyOn(S3Client.prototype, "send").mockImplementation(async (command: unknown) => {
		if (command instanceof GetObjectCommand) {
			const body = objects.get(command.input.Key ?? "");
			if (body === undefined)
				throw new S3ServiceException({
					name: "NoSuchKey",
					$fault: "client",
					$metadata: {
						httpStatusCode: 404,
					},
				});
			return {
				Body: {
					transformToString: async () => body,
				},
				ContentLength: Buffer.byteLength(body),
			};
		}
		if (command instanceof PutObjectCommand) {
			const key = command.input.Key ?? "";
			if (key.endsWith("receipt.json") && failReceipt)
				throw new Error("Receipt publication unavailable");
			if (typeof command.input.Body !== "string") throw new Error("Expected document bytes");
			written.push(key);
			objects.set(key, command.input.Body);
			return {};
		}
		if (command instanceof ListObjectsV2Command)
			return {
				Contents: [
					...objects.keys(),
				]
					.filter((key) => key.startsWith(command.input.Prefix ?? ""))
					.map((Key) => ({
						Key,
					})),
				IsTruncated: false,
			};
		throw new Error("Unexpected S3 operation");
	});
	const database = new Kysely<Database>({
		dialect: new PostgresDialect({
			pool: new Pool(),
		}),
	});
	const noticeQueryFn = vi.spyOn(database.getExecutor(), "executeQuery").mockResolvedValue({
		rows: [],
	});
	const client = new S3Client({
		region: "de",
		endpoint: "https://s3.example.test",
		forcePathStyle: true,
		credentials: {
			accessKeyId: "test",
			secretAccessKey: "test",
		},
	});
	try {
		const contracts = await Effect.runPromise(
			createPurchaseContractsFx({
				database,
				storage: {
					client,
					bucket: "private",
				},
			}),
		);
		expect(
			(await Effect.runPromise(contracts.confirmFx(user, order).pipe(Effect.result)))._tag,
		).toBe("Failure");
		const original = objects.get(`${root}contract.html`);
		expect(original).toContain("EUR 29.04");
		expect(noticeQueryFn).not.toHaveBeenCalled();
		expect(await Effect.runPromise(contracts.listFx(user))).toEqual([]);
		failReceipt = false;
		await Effect.runPromise(contracts.confirmFx(user, order));
		await Effect.runPromise(
			contracts.confirmFx(user, {
				...order,
				consentHash: "b".repeat(64),
			}),
		);
		expect(objects.get(`${root}contract.html`)).toBe(original);
		expect(written.filter((key) => key.endsWith("contract.html"))).toHaveLength(1);
		const sha256 = createHash("sha256")
			.update(original ?? "")
			.digest("hex");
		expect(noticeQueryFn.mock.calls.map(([query]) => query.parameters)).toEqual([
			[
				user,
				order.id,
				sha256,
			],
			[
				user,
				order.id,
				sha256,
			],
		]);
		expect(await Effect.runPromise(contracts.listFx(user))).toEqual([
			{
				id: "cs_order",
				license: "serakki",
				name: "Serakki",
				at: new Date(order.at * 1000).toISOString(),
			},
		]);
		const url = new URL(await Effect.runPromise(contracts.downloadFx(user, "cs_order")));
		expect(url.pathname).toContain("/contracts/owner/cs_order/contract.html");
		expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
		expect(await Effect.runPromise(contracts.listFx("other"))).toEqual([]);
		expect(
			(await Effect.runPromise(contracts.downloadFx("other", "cs_order").pipe(Effect.result)))
				._tag,
		).toBe("Failure");
		expect(
			(await Effect.runPromise(contracts.downloadFx(user, "../other").pipe(Effect.result)))
				._tag,
		).toBe("Failure");
		const freeDraft = {
			...draft,
			session: "cs_free",
			subtotal: 0,
			consent: null,
		};
		objects.set(
			`contracts/${user}/cs_free/draft.json`,
			JSON.stringify({
				draft: freeDraft,
				documents: PurchaseContractDocuments,
			}),
		);
		await Effect.runPromise(
			contracts.confirmFx(user, {
				...order,
				id: "cs_free",
				subtotal: 0,
				tax: 0,
				total: 0,
				consent: null,
				consentHash: null,
			}),
		);
		expect(objects.has(`contracts/${user}/cs_free/receipt.json`)).toBe(true);
		expect(noticeQueryFn).toHaveBeenCalledTimes(2);
		expect((await Effect.runPromise(contracts.listFx(user))).map(({ id }) => id)).toEqual([
			order.id,
		]);
	} finally {
		client.destroy();
		await database.destroy();
	}
});
