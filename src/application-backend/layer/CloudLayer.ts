import { readEntitlementsFx } from "~/entitlement/fx/readEntitlementsFx";
import { syncStripeEntitlementsFx } from "~/stripe/fx/syncStripeEntitlementsFx";
import { Context, Effect, Layer } from "effect";
import { Pool } from "pg";
import { Kysely, PostgresDialect } from "kysely";
import type { Database } from "~/database/type/Database";
import { S3Client } from "@aws-sdk/client-s3";
import { z } from "zod";
import { UserDataStorageConfigurationSchema } from "~/user-data/schema/UserDataStorageConfigurationSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { createStorageGameDirectoryCatalogFx } from "~/game-catalog/fx/createStorageGameDirectoryCatalogFx";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";
import { createRegistrationCapacityFx } from "~/registration/fx/createRegistrationCapacityFx";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import { refreshStoragePackCatalogFx } from "~/pack-catalog/fx/refreshStoragePackCatalogFx";
import type { StoragePackCatalog } from "~/pack-catalog/service/StoragePackCatalog";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";
import { createUserDataCdnFx } from "~/user-data/fx/createUserDataCdnFx";
import { UserDataFileSigner } from "~/user-data/service/UserDataFileSigner";
import { createUserDataFileSignerFx } from "~/user-data/fx/createUserDataFileSignerFx";
import { UserDataCdn } from "~/user-data/service/UserDataCdn";
import { AuthMail } from "~/authentication-mail/service/AuthMail";
import { createAuthMailFx } from "~/authentication-mail/fx/createAuthMailFx";
import { createWelcomeMailFx } from "~/authentication-mail/fx/createWelcomeMailFx";
import { createPurchaseContractsFx } from "~/purchase-contract/fx/createPurchaseContractsFx";
import { createStripeEntitlementSourceFx } from "~/stripe/fx/createStripeEntitlementSourceFx";
import { createStripeCustomerFx } from "~/stripe/fx/createStripeCustomerFx";
import { createStripeCheckoutFx } from "~/stripe/fx/createStripeCheckoutFx";
import { handleStripeWebhookFx } from "~/stripe/fx/handleStripeWebhookFx";

/** Construction opens no database connection; only a protected operation acquires persistence. */
export const CloudLayer = Layer.effectContext(
	Effect.gen(function* () {
		const env = process.env;
		const environment = env.APP_ENV ?? "";
		const catalogPublicationStorage = env.SERAKKI_CATALOG_PUBLICATION_STORAGE ?? "[]";
		const stripe = yield* createStripeEntitlementSourceFx({
			key: env.STRIPE_API_KEY,
			environment,
		});
		const customer = yield* createStripeCustomerFx({
			key: env.STRIPE_API_KEY,
			environment,
		});
		const userDataCdn = yield* createUserDataCdnFx({
			origin: env.SERAKKI_USER_DATA_ORIGIN,
			key: env.SERAKKI_USER_DATA_KEY,
		});
		const origin = env.SERAKKI_APP_ORIGIN ?? "https://serakki.dev";
		const checkout = yield* createStripeCheckoutFx({
			key: env.STRIPE_API_KEY,
			publicKey: env.STRIPE_PUBLIC_KEY,
			environment,
			origin,
			offers: env.SERAKKI_STRIPE_OFFERS,
			policy: env.SERAKKI_CHECKOUT_POLICY,
			prepareContractFx: (draft) => Effect.suspend(() => contracts.prepareFx(draft)),
		});
		const stripeWebhookSecret = env.STRIPE_WEBHOOK_SECRET;
		const authMail = yield* createAuthMailFx({
			origin,
			assetOrigin: env.SERAKKI_ASSET_ORIGIN,
			apiKey: env.SERAKKI_AUTH_MAIL_KEY,
			sender: env.SERAKKI_AUTH_MAIL_SENDER,
			name: env.SERAKKI_AUTH_MAIL_NAME,
		});
		const database = new Kysely<Database>({
			dialect: new PostgresDialect({
				pool: new Pool({
					connectionString: env.DATABASE_URL,
					max: 4,
					connectionTimeoutMillis: 5000,
					idleTimeoutMillis: 10000,
				}),
			}),
		});
		const welcome = yield* createWelcomeMailFx({
			origin,
			apiKey: env.SERAKKI_AUTH_MAIL_KEY,
			sender: env.SERAKKI_AUTH_MAIL_SENDER,
			name: env.SERAKKI_AUTH_MAIL_NAME,
		});
		yield* Effect.addFinalizer(() => Effect.promise(() => database.destroy()));
		// An unconfigured private store rejects account acquisition, never public startup.
		const storageConfiguration = z
			.preprocess((value) => {
				if (typeof value !== "string") return value;
				try {
					return JSON.parse(value);
				} catch {
					return undefined;
				}
			}, UserDataStorageConfigurationSchema)
			.safeParse(env.SERAKKI_USER_DATA_STORAGE);
		const storage = storageConfiguration.success ? storageConfiguration.data : undefined;
		const storageClient =
			storage === undefined
				? undefined
				: yield* Effect.acquireRelease(
						Effect.sync(
							() =>
								new S3Client({
									endpoint: storage.endpoint,
									region: storage.region,
									forcePathStyle: true,
									maxAttempts: 1,
									requestChecksumCalculation: "WHEN_REQUIRED",
									requestHandler: {
										connectionTimeout: 3_000,
										requestTimeout: 10_000,
									},
									credentials: {
										accessKeyId: storage.accessKeyId,
										secretAccessKey: storage.secretAccessKey,
									},
								}),
						),
						(client) => Effect.sync(() => client.destroy()),
					);
		const fileSigner = yield* createUserDataFileSignerFx(
			storageClient === undefined || storage === undefined
				? undefined
				: {
						client: storageClient,
						bucket: storage.bucket,
					},
		);
		const contracts = yield* createPurchaseContractsFx({
			database,
			storage:
				storageClient === undefined || storage === undefined
					? undefined
					: {
							client: storageClient,
							bucket: storage.bucket,
						},
		});
		const registration = yield* createRegistrationCapacityFx({
			database,
			limit: env.SERAKKI_REGISTRATION_LIMIT,
		});
		const auth = yield* createHostedAuthFx({
			database,
			registration,
			secret: env.DATABASE_URL ? env.SERAKKI_AUTH_SECRET : undefined,
			origin,
			origins: z.array(z.url()).parse(JSON.parse(env.SERAKKI_AUTH_ORIGINS ?? "[]")),
			sendFn: (message) =>
				Effect.runPromise(
					measureCloudOperationFx("mail.send", authMail.sendFx(message), {
						environment,
					}),
					{
						signal: message.signal,
					},
				),
		});
		const storageCatalog = yield* createStoragePackCatalogFx(
			yield* Effect.try(() => JSON.parse(env.SERAKKI_CATALOG_STORAGE ?? "[]")),
		);
		const catalog = {
			sources: storageCatalog.sources,
			readSourceFx: (url, projects) =>
				measureCloudOperationFx(
					"bunny.catalog-source",
					storageCatalog.readSourceFx(url, projects),
					{
						environment,
					},
				),
			readProjectFx: (url, projectId) =>
				measureCloudOperationFx(
					"bunny.pack",
					storageCatalog.readProjectFx(url, projectId),
					{
						environment,
					},
				),
			readFx: (url) =>
				measureCloudOperationFx("bunny.catalog", storageCatalog.readFx(url), {
					environment,
				}),
		} satisfies StoragePackCatalog;
		const readUserEntitlementsFx = (user: string) =>
			measureCloudOperationFx(
				"database.entitlements",
				readEntitlementsFx({
					database,
					user,
				}),
				{
					environment,
				},
			);
		const createUserBackendFx = Effect.fn("createUserBackendFx")(function* (
			userId: IdSchema.Type,
		) {
			const games = yield* createStorageGameDirectoryCatalogFx({
				storage: catalog,
				readEntitlementsFx: Effect.suspend(() => cloud.readEntitlementsFx(userId)),
				communitySource:
					env.SERAKKI_COMMUNITY_ORIGIN === undefined
						? undefined
						: new URL(env.SERAKKI_COMMUNITY_ORIGIN).href,
				miniGame: {
					source: env.SERAKKI_PUBLIC_ORIGIN ?? "https://public.serakki.dev",
					projectId: "serakki-mini",
				},
				premium:
					env.SERAKKI_PREMIUM_ORIGIN === undefined
						? undefined
						: {
								origin: env.SERAKKI_PREMIUM_ORIGIN,
								key: env.SERAKKI_PREMIUM_KEY,
							},
			});
			return {
				games,
				diagnostics: {
					writeFx: () => Effect.void,
					writeApplicationFx: () => Effect.void,
				},
				writeIncidentFx: () => Effect.void,
			};
		});
		const cloud: CloudBackend = {
			database,
			registration,
			welcome,
			contracts,
			checkout: {
				createFx: (customer, request) =>
					measureCloudOperationFx(
						"stripe.checkout",
						checkout.createFx(customer, request),
						{
							environment,
						},
					),
			},
			stripeWebhookFx: (request) =>
				measureCloudOperationFx(
					"stripe.webhook",
					handleStripeWebhookFx({
						request,
						secret: stripeWebhookSecret,
						database,
						source: stripe,
						contracts,
					}),
					{
						environment,
					},
				),
			refreshPackCatalogFx: measureCloudOperationFx(
				"bunny.catalog-refresh",
				Effect.gen(function* () {
					const storage = yield* Effect.try(() => JSON.parse(catalogPublicationStorage));
					return yield* refreshStoragePackCatalogFx(storage);
				}).pipe(Effect.scoped),
				{
					environment,
				},
			),
			readEntitlementsFx: readUserEntitlementsFx,
			syncEntitlementsFx: (user) =>
				measureCloudOperationFx(
					"stripe.entitlement-sync",
					Effect.gen(function* () {
						const binding = yield* Effect.tryPromise(() =>
							database
								.selectFrom("stripe")
								.select("customer")
								.where("user", "=", user)
								.executeTakeFirst(),
						);
						if (binding)
							yield* syncStripeEntitlementsFx({
								database,
								source: stripe,
								contracts,
								customer: binding.customer,
							});
					}),
					{
						environment,
					},
				),
			customer: {
				createFx: (user, until) =>
					measureCloudOperationFx("stripe.customer", customer.createFx(user, until), {
						environment,
					}),
			},
			auth: {
				configured: auth.configured,
				requestFx: (path, request) =>
					measureCloudOperationFx("auth.request", auth.requestFx(path, request), {
						environment,
						authProvider: "self-hosted",
					}),
				readSessionFx: (request) =>
					measureCloudOperationFx("auth.session", auth.readSessionFx(request), {
						environment,
						authProvider: "self-hosted",
					}),
			},
			origin,
			createUserBackendFx,
			databaseConfigured: Boolean(env.DATABASE_URL),
		};
		return Context.make(CloudBackend, cloud).pipe(
			Context.add(AuthMail, authMail),
			Context.add(UserDataCdn, {
				issueAccessFx: (userId) =>
					measureCloudOperationFx("bunny.cdn-sign", userDataCdn.issueAccessFx(userId), {
						environment,
					}),
			}),
			Context.add(UserDataFileSigner, {
				signFx: (userId, request) =>
					measureCloudOperationFx("bunny.s3-sign", fileSigner.signFx(userId, request), {
						environment,
					}),
			}),
		);
	}),
);
