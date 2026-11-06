import {
	GetObjectCommand,
	ListObjectsV2Command,
	PutObjectCommand,
	S3ServiceException,
	type S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createHash } from "node:crypto";
import { Effect } from "effect";
import { type Kysely, sql } from "kysely";
import { z } from "zod";
import type { Database } from "~/database/type/Database";
import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import { StripeError } from "~/stripe/error/StripeError";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { PurchaseContractDraftSchema } from "../schema/PurchaseContractDraftSchema";
import { PurchaseContractOrderSchema } from "../schema/PurchaseContractOrderSchema";
import { PurchaseContractSummarySchema } from "../schema/PurchaseContractSummarySchema";
import { PurchaseContractDocuments } from "../constant/PurchaseContractDocuments";
import { renderPurchaseContractFn } from "../fn/renderPurchaseContractFn";
import type { PurchaseContracts } from "../service/PurchaseContracts";
import { PurchaseContractAcknowledgmentSchema } from "../schema/PurchaseContractAcknowledgmentSchema";
import type { PurchaseContractNoticeSchema } from "../schema/PurchaseContractNoticeSchema";
import { PurchaseContractNoticeError } from "../error/PurchaseContractNoticeError";

const storedDraftSchema = z.strictObject({
	draft: PurchaseContractDraftSchema,
	documents: z.strictObject({
		terms: z.string(),
		license: z.string(),
		playtest: z.string(),
		hash: z.string().regex(/^[a-f0-9]{64}$/),
	}),
});
const segmentSchema = IdSchema.regex(/^[A-Za-z0-9_-]+$/);
const receiptSchema = PurchaseContractSummarySchema.extend({
	id: segmentSchema,
	sha256: z.string().regex(/^[a-f0-9]{64}$/),
});

/** Server-only contract storage is outside writable user folders and their ordinary deletion prefix. */
export const createPurchaseContractsFx = Effect.fn("createPurchaseContractsFx")(
	function* (options: {
		readonly database: Kysely<Database>;
		readonly storage?: {
			readonly client: S3Client;
			readonly bucket: string;
		};
	}) {
		const unavailable = new StripeError({
			reason: "unavailable",
		});
		const rootFx = (user: string, session?: string) =>
			Effect.try({
				try: () =>
					`contracts/${segmentSchema.parse(user)}/${session === undefined ? "" : `${segmentSchema.parse(session)}/`}`,
				catch: () => unavailable,
			});
		const readFx = (key: string) =>
			Effect.tryPromise({
				try: async () => {
					if (!options.storage) throw unavailable;
					try {
						const result = await options.storage.client.send(
							new GetObjectCommand({
								Bucket: options.storage.bucket,
								Key: key,
							}),
						);
						if (!result.Body || (result.ContentLength ?? 0) > 1_048_576)
							throw unavailable;
						return await result.Body.transformToString();
					} catch (error) {
						if (
							error instanceof S3ServiceException &&
							error.$metadata.httpStatusCode === 404
						)
							return undefined;
						throw error;
					}
				},
				catch: () => unavailable,
			});
		const writeFx = (key: string, body: string, html = false) =>
			Effect.tryPromise({
				try: async () => {
					if (!options.storage) throw unavailable;
					await options.storage.client.send(
						new PutObjectCommand({
							Bucket: options.storage.bucket,
							Key: key,
							Body: body,
							ContentType: html
								? "text/html; charset=utf-8"
								: "application/json; charset=utf-8",
							CacheControl: "private, no-store",
							...(html
								? {
										ContentDisposition:
											'attachment; filename="serakki-contract.html"',
									}
								: {}),
						}),
					);
				},
				catch: () => unavailable,
			});
		const readReceiptFx = (root: string, id: string, body: string | undefined) =>
			Effect.gen(function* () {
				const receipt = yield* Effect.try({
					try: () => receiptSchema.parse(JSON.parse(body ?? "")),
					catch: () => unavailable,
				});
				const html = yield* readFx(`${root}contract.html`);
				if (
					receipt.id !== id ||
					html === undefined ||
					createHash("sha256").update(html).digest("hex") !== receipt.sha256
				)
					return yield* Effect.fail(unavailable);
				return receipt;
			});
		const registerNoticeFx = (
			database: Kysely<Database>,
			user: string,
			document: string,
			sha256: string,
		) =>
			Effect.tryPromise({
				try: async () => {
					await database
						.insertInto("user_notice")
						.values({
							user,
							document,
							sha256,
						})
						.onConflict((conflict) =>
							conflict
								.columns([
									"user",
									"document",
								])
								.doNothing(),
						)
						.execute();
				},
				catch: () => unavailable,
			});
		const noticeUnavailable = new PurchaseContractNoticeError({
			reason: "unavailable",
		});
		const contracts: PurchaseContracts = {
			prepareFx: (input) =>
				withDatabaseTransactionFx({
					database: options.database,
					runFx: (transaction) =>
						Effect.gen(function* () {
							const draft = yield* Effect.try({
								try: () => PurchaseContractDraftSchema.parse(input),
								catch: () => unavailable,
							});
							// Same Customer lock as settlement: repeated creation never replaces an already prepared copy.
							const binding = yield* Effect.tryPromise(() =>
								transaction
									.selectFrom("stripe")
									.select("user")
									.where("customer", "=", draft.customer)
									.forUpdate()
									.executeTakeFirstOrThrow(),
							);
							const root = yield* rootFx(binding.user, draft.session);
							const previous = yield* readFx(`${root}draft.json`);
							if (previous !== undefined) {
								const stored = yield* Effect.try({
									try: () => storedDraftSchema.parse(JSON.parse(previous)),
									catch: () => unavailable,
								});
								if (
									JSON.stringify(stored.draft) !== JSON.stringify(draft) ||
									stored.documents.hash !== PurchaseContractDocuments.hash
								)
									return yield* Effect.fail(unavailable);
								return;
							}
							yield* writeFx(
								`${root}draft.json`,
								JSON.stringify({
									draft,
									documents: PurchaseContractDocuments,
								}),
							);
						}),
				}).pipe(Effect.mapError(() => unavailable)),
			confirmFx: (user, input, database = options.database) =>
				Effect.gen(function* () {
					const order = yield* Effect.try({
						try: () => PurchaseContractOrderSchema.parse(input),
						catch: () => unavailable,
					});
					const root = yield* rootFx(user, order.id);
					const previous = yield* readFx(`${root}receipt.json`);
					if (previous !== undefined) {
						const receipt = yield* readReceiptFx(root, order.id, previous);
						if (order.total > 0)
							yield* registerNoticeFx(database, user, order.id, receipt.sha256);
						return;
					}
					const body = yield* readFx(`${root}draft.json`);
					if (body === undefined) return yield* Effect.fail(unavailable);
					const stored = yield* Effect.try({
						try: () => storedDraftSchema.parse(JSON.parse(body)),
						catch: () => unavailable,
					});
					const { draft, documents } = stored;
					const documentsHash = createHash("sha256")
						.update(
							JSON.stringify([
								documents.terms,
								documents.license,
								documents.playtest,
							]),
						)
						.digest("hex");
					if (
						draft.customer !== order.customer ||
						draft.session !== order.id ||
						documents.hash !== documentsHash ||
						order.documents !== documentsHash
					)
						return yield* Effect.fail(unavailable);
					const consentMatches =
						draft.consent === null
							? order.total === 0 &&
								order.consent === null &&
								order.consentHash === null
							: order.total > 0 &&
								order.consent === "accepted" &&
								order.consentHash ===
									createHash("sha256").update(draft.consent).digest("hex");
					if (!consentMatches) return yield* Effect.fail(unavailable);
					const html = renderPurchaseContractFn(draft, order, documents);
					const existingHtml = yield* readFx(`${root}contract.html`);
					if (existingHtml !== undefined && existingHtml !== html)
						return yield* Effect.fail(unavailable);
					// biome-ignore lint/plugin/review-if-heavy-block: Independent receipt, storage and content guards precede publication. The missing HTML body is repaired before its receipt becomes visible.
					if (existingHtml === undefined)
						yield* writeFx(`${root}contract.html`, html, true);
					const sha256 = createHash("sha256").update(html).digest("hex");
					// Publishing this receipt is last; a failed write remains discoverable by the next shared sync.
					yield* writeFx(
						`${root}receipt.json`,
						JSON.stringify({
							id: order.id,
							license: draft.license,
							name: draft.name,
							at: new Date(order.at * 1000).toISOString(),
							sha256,
						}),
					);
					// Shared sync passes its transaction: no nested pool checkout while its Customer lock is held.
					if (order.total > 0) yield* registerNoticeFx(database, user, order.id, sha256);
				}),
			listFx: (user) =>
				Effect.gen(function* () {
					const prefix = yield* rootFx(user);
					const keys = yield* Effect.tryPromise({
						try: async () => {
							if (!options.storage) throw unavailable;
							const keys: string[] = [];
							let token: string | undefined;
							const tokens = new Set<string>();
							do {
								const page = await options.storage.client.send(
									new ListObjectsV2Command({
										Bucket: options.storage.bucket,
										Prefix: prefix,
										ContinuationToken: token,
									}),
								);
								for (const object of page.Contents ?? [])
									if (
										object.Key?.startsWith(prefix) &&
										object.Key.endsWith("/receipt.json")
									)
										keys.push(object.Key);
								token = page.IsTruncated ? page.NextContinuationToken : undefined;
								if (page.IsTruncated && (!token || tokens.has(token)))
									throw unavailable;
								if (token) tokens.add(token);
							} while (token);
							return keys;
						},
						catch: () => unavailable,
					});
					const summaries: PurchaseContractSummarySchema.Type[] = [];
					for (const key of keys) {
						const body = yield* readFx(key);
						const receipt = yield* Effect.try({
							try: () => receiptSchema.parse(JSON.parse(body ?? "")),
							catch: () => unavailable,
						});
						if (key !== `${prefix}${receipt.id}/receipt.json`)
							return yield* Effect.fail(unavailable);
						const draft = yield* readFx(`${prefix}${receipt.id}/draft.json`);
						const stored = yield* Effect.try({
							try: () => storedDraftSchema.parse(JSON.parse(draft ?? "")),
							catch: () => unavailable,
						});
						if (stored.draft.subtotal <= stored.draft.discount) continue;
						summaries.push({
							id: receipt.id,
							license: receipt.license,
							name: receipt.name,
							at: receipt.at,
						});
					}
					return summaries.sort((a, b) => b.at.localeCompare(a.at));
				}),
			downloadFx: (user, id) =>
				Effect.gen(function* () {
					const root = yield* rootFx(user, id);
					const body = yield* readFx(`${root}receipt.json`);
					yield* readReceiptFx(root, id, body);
					return yield* Effect.tryPromise({
						try: async () => {
							if (!options.storage) throw unavailable;
							return await getSignedUrl(
								options.storage.client,
								new GetObjectCommand({
									Bucket: options.storage.bucket,
									Key: `${root}contract.html`,
								}),
								{
									expiresIn: 300,
								},
							);
						},
						catch: () => unavailable,
					});
				}),
			pendingFx: (user) =>
				Effect.gen(function* () {
					const rows = yield* Effect.tryPromise({
						try: () =>
							options.database
								.selectFrom("user_notice")
								.select([
									"document",
									"sha256",
								])
								.where("user", "=", user)
								.where("at", "is", null)
								.orderBy("document")
								.execute(),
						catch: () => noticeUnavailable,
					});
					const notices: PurchaseContractNoticeSchema.Type[] = [];
					for (const row of rows) {
						const root = yield* rootFx(user, row.document);
						const body = yield* readFx(`${root}receipt.json`);
						const receipt = yield* readReceiptFx(root, row.document, body);
						if (receipt.sha256 !== row.sha256)
							return yield* Effect.fail(noticeUnavailable);
						notices.push(receipt);
					}
					return notices.sort((a, b) => a.at.localeCompare(b.at));
				}).pipe(Effect.mapError(() => noticeUnavailable)),
			acknowledgeFx: (user, input) =>
				Effect.gen(function* () {
					const document = new PurchaseContractNoticeError({
						reason: "document",
					});
					const acknowledgment = yield* Effect.try({
						try: () => PurchaseContractAcknowledgmentSchema.parse(input),
						catch: () => document,
					});
					const row = yield* Effect.tryPromise({
						try: () =>
							options.database
								.selectFrom("user_notice")
								.select("sha256")
								.where("user", "=", user)
								.where("document", "=", acknowledgment.id)
								.where("sha256", "=", acknowledgment.sha256)
								.executeTakeFirst(),
						catch: () => noticeUnavailable,
					});
					if (!row) return yield* Effect.fail(document);
					yield* Effect.gen(function* () {
						const root = yield* rootFx(user, acknowledgment.id);
						const body = yield* readFx(`${root}receipt.json`);
						const receipt = yield* readReceiptFx(root, acknowledgment.id, body);
						if (receipt.sha256 !== acknowledgment.sha256)
							return yield* Effect.fail(noticeUnavailable);
					}).pipe(Effect.mapError(() => noticeUnavailable));
					yield* Effect.tryPromise({
						try: async () => {
							await options.database
								.updateTable("user_notice")
								.set({
									at: sql<Date>`clock_timestamp()`,
								})
								.where("user", "=", user)
								.where("document", "=", acknowledgment.id)
								.where("sha256", "=", acknowledgment.sha256)
								.where("at", "is", null)
								.execute();
						},
						catch: () => noticeUnavailable,
					});
				}),
			requireNoticeFx: (user) =>
				Effect.gen(function* () {
					const row = yield* Effect.tryPromise({
						try: () =>
							options.database
								.selectFrom("user_notice")
								.select("document")
								.where("user", "=", user)
								.where("at", "is", null)
								.limit(1)
								.executeTakeFirst(),
						catch: () => noticeUnavailable,
					});
					if (row)
						return yield* Effect.fail(
							new PurchaseContractNoticeError({
								reason: "pending",
							}),
						);
				}),
		};
		return contracts;
	},
);
