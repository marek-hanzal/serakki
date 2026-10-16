import { Context, Effect, Layer, ManagedRuntime } from "effect";
import { Pool } from "pg";
import { Kysely, PostgresDialect } from "kysely";
import type { Database } from "~/database/type/Database";
import { S3Client } from "@aws-sdk/client-s3";
import { z } from "zod";
import { UserDataStorageConfigurationSchema } from "~/user-data/schema/UserDataStorageConfigurationSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { createStorageGameDirectoryCatalogFx } from "~/game-catalog/fx/createStorageGameDirectoryCatalogFx";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";
import { createRegistrationAcceptanceFx } from "~/registration/fx/createRegistrationAcceptanceFx";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { createUserDataCdnFx } from "~/user-data/fx/createUserDataCdnFx";
import { UserDataFileSigner } from "~/user-data/service/UserDataFileSigner";
import { createUserDataFileSignerFx } from "~/user-data/fx/createUserDataFileSignerFx";
import { UserDataCdn } from "~/user-data/service/UserDataCdn";
import { AuthMail } from "~/authentication-mail/service/AuthMail";
import { createAuthMailFx } from "~/authentication-mail/fx/createAuthMailFx";
import { createStripeCatalogFx } from "~/stripe/fx/createStripeCatalogFx";
import { createStripeCustomerFx } from "~/stripe/fx/createStripeCustomerFx";

/** Construction opens no database connection; only a protected operation acquires persistence. */
export const CloudLayer = Layer.effectContext(
	Effect.gen(function* () {
		const env = process.env;
		const stripe = yield* createStripeCatalogFx({
			key: env.STRIPE_API_KEY,
			environment: env.APP_ENV ?? "",
		});
		const customer = yield* createStripeCustomerFx({
			key: env.STRIPE_API_KEY,
			environment: env.APP_ENV ?? "",
		});
		const userDataCdn = yield* createUserDataCdnFx({
			origin: env.SERAKKI_USER_DATA_ORIGIN,
			key: env.SERAKKI_USER_DATA_KEY,
		});
		const origin = env.SERAKKI_APP_ORIGIN ?? "https://serakki.dev";
		const authMail = yield* createAuthMailFx({
			origin,
			apiKey: env.SERAKKI_AUTH_MAIL_KEY,
			sender: env.SERAKKI_AUTH_MAIL_SENDER,
			name: env.SERAKKI_AUTH_MAIL_NAME,
			callbackOrigins: z.array(z.url()).parse(JSON.parse(env.SERAKKI_AUTH_ORIGINS ?? "[]")),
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
		const auth = yield* createHostedAuthFx({
			database,
			secret: env.DATABASE_URL ? env.SERAKKI_AUTH_SECRET : undefined,
			origin,
			origins: z.array(z.url()).parse(JSON.parse(env.SERAKKI_AUTH_ORIGINS ?? "[]")),
			sendFn: (message) =>
				Effect.runPromise(authMail.sendFx(message), {
					signal: message.signal,
				}),
		});
		const acceptance = yield* createRegistrationAcceptanceFx({
			secret: env.SERAKKI_AUTH_SECRET ?? "",
			issuer: origin,
		});
		const catalog = yield* createStoragePackCatalogFx(
			yield* Effect.try(() => JSON.parse(env.SERAKKI_CATALOG_STORAGE ?? "[]")),
		);
		const games = yield* createStorageGameDirectoryCatalogFx({
			storage: catalog,
			defaultGame: yield* Effect.try(() => {
				const value = env.SERAKKI_DEFAULT_GAME;
				return value === undefined ? undefined : JSON.parse(value);
			}),
		});
		const diagnostics: Pick<DiagnosticLog, "writeFx" | "writeApplicationFx"> = {
			writeFx: (record) =>
				Effect.sync(() =>
					console.info(
						JSON.stringify({
							source: "game",
							record,
						}),
					),
				),
			writeApplicationFx: (record) =>
				Effect.sync(() =>
					console.info(
						JSON.stringify({
							source: "application",
							record,
						}),
					),
				),
		};
		const createUserBackendFx = Effect.fn("createUserBackendFx")((_userId: IdSchema.Type) =>
			Effect.succeed({
				games,
				diagnostics,
				writeIncidentFx: () =>
					Effect.fail(
						new Error("Cloud incident files use the signed remote filesystem."),
					),
			}),
		);
		const cloud: CloudBackend = {
			database,
			stripe,
			customer,
			auth,
			acceptance,
			origin,
			createUserBackendFx,
			databaseConfigured: Boolean(env.DATABASE_URL),
			readCatalogFx: catalog.readFx,
		};
		return Context.make(CloudBackend, cloud).pipe(
			Context.add(AuthMail, authMail),
			Context.add(UserDataCdn, userDataCdn),
			Context.add(UserDataFileSigner, fileSigner),
		);
	}),
);

export const cloudRuntime = ManagedRuntime.make(CloudLayer);
