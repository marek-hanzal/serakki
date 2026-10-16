import { Context, Effect, Layer, ManagedRuntime } from "effect";
import { Pool } from "pg";
import { Kysely, PostgresDialect } from "kysely";
import type { Database } from "~/database/type/Database";
import { createS3ProjectResourceStorageFx } from "~/project-authoring/fx/createS3ProjectResourceStorageFx";
import { createPostgresProjectRepositoryFx } from "~/project-authoring/fx/createPostgresProjectRepositoryFx";
import { createPostgresGameSaveStorageFx } from "~/game-persistence/fx/createPostgresGameSaveStorageFx";
import { createPostgresPreferencesFx } from "~/application-settings/fx/createPostgresPreferencesFx";
import { createPostgresHostedPublicationFx } from "~/hosted-publication/fx/createPostgresHostedPublicationFx";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";
import { createRegistrationAcceptanceFx } from "~/registration/fx/createRegistrationAcceptanceFx";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import { activateHostedPublicationFx } from "~/hosted-publication/fx/activateHostedPublicationFx";
import { writePostgresGameIncidentFx } from "~/game-incident/fx/writePostgresGameIncidentFx";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import type { ApplicationBackend } from "~/application-backend/service/ApplicationBackend";
import { ApplicationDataLayer } from "./ApplicationDataLayer";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { createUserDataCdnFx } from "~/user-data/fx/createUserDataCdnFx";
import { UserDataCdn } from "~/user-data/service/UserDataCdn";

declare const __SERAKKI_TERMS_VERSION__: string;
declare const __SERAKKI_PUBLICATION_JSON__: string;
declare const __SERAKKI_PUBLICATION_HASH__: string;

/** This server composition captures the build's exact candidate/hash pair once. */
const publication:
	| {
			readonly candidate: unknown;
			readonly hash: string;
	  }
	| undefined =
	typeof __SERAKKI_PUBLICATION_JSON__ === "undefined" ||
	typeof __SERAKKI_PUBLICATION_HASH__ === "undefined"
		? undefined
		: {
				candidate: JSON.parse(__SERAKKI_PUBLICATION_JSON__),
				hash: __SERAKKI_PUBLICATION_HASH__,
			};

/** Construction opens no database connection; only a protected operation acquires persistence. */
export const CloudLayer = Layer.effectContext(
	Effect.gen(function* () {
		const env = process.env;
		const userDataCdn = yield* createUserDataCdnFx({
			origin: env.SERAKKI_USER_DATA_ORIGIN,
			key: env.SERAKKI_USER_DATA_KEY,
		});
		const origin = env.SERAKKI_APP_ORIGIN ?? "https://serakki.dev";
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
		const resources = yield* createS3ProjectResourceStorageFx({
			endpoint: env.S3_ENDPOINT,
			region: env.S3_REGION ?? "de",
			bucket: env.S3_BUCKET,
			accessKeyId: env.S3_ACCESS_KEY_ID,
			secretAccessKey: env.S3_SECRET_ACCESS_KEY,
		});
		const projects = yield* createPostgresProjectRepositoryFx({
			database,
			publishResourceFx: resources.publishFx,
		});
		const saves = yield* createPostgresGameSaveStorageFx({
			database,
		});
		const preferences = yield* createPostgresPreferencesFx(database);
		const activePublication = yield* createPostgresHostedPublicationFx(database);
		const auth = yield* createHostedAuthFx({
			authBaseUrl: env.NEON_AUTH_BASE_URL,
			cookieSecret: env.SERAKKI_AUTH_SECRET,
			apiOrigin: origin,
		});
		const acceptance = yield* createRegistrationAcceptanceFx({
			secret: env.SERAKKI_AUTH_SECRET ?? "",
			issuer: origin,
		});
		const catalog = yield* createStoragePackCatalogFx(
			yield* Effect.try(() => JSON.parse(env.SERAKKI_CATALOG_STORAGE ?? "[]")),
		);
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
		const backend: ApplicationBackend = {
			games: {
				listFx: activePublication.listGamesFx,
				readFx: activePublication.readGameFx,
				importFx: () =>
					Effect.fail(new Error("Native game directories are unavailable in the cloud.")),
				removeFx: () =>
					Effect.fail(new Error("Published bundled games cannot be removed.")),
				releaseResourcesFx: () => Effect.void,
			},
			saves,
			...preferences,
			diagnostics,
			editorProjects: {
				type: "unavailable",
				message: "Native build and directory operations are unavailable in the cloud.",
			},
			projectBackend: {
				ownership: {
					type: "ready",
					repository: projects,
				},
				diagnostics,
				awaitIdleFx: projects.awaitIdleFx,
				notifyProjectChangedFn: () => {},
			},
			writeIncidentFx: (incident) =>
				writePostgresGameIncidentFx({
					database,
					incident,
				}),
		};
		const cloud: CloudBackend = {
			database,
			auth,
			acceptance,
			origin,
			backend,
			databaseConfigured: Boolean(env.DATABASE_URL),
			termsVersion:
				typeof __SERAKKI_TERMS_VERSION__ === "undefined"
					? "unconfigured"
					: __SERAKKI_TERMS_VERSION__,
			readCatalogFx: catalog.readFx,
			readEditorResourceUrlFx: (input) =>
				projects
					.readResourceLocationFx(input)
					.pipe(
						Effect.flatMap((location) =>
							location === null
								? Effect.succeed(null)
								: resources.resolveUrlFx(location),
						),
					),
			activatePublicationFx: (hash) =>
				Effect.suspend(() =>
					publication === undefined
						? Effect.fail(new Error("Publication metadata is unavailable."))
						: activateHostedPublicationFx({
								candidate: publication.candidate,
								expectedHash: publication.hash,
								requestedHash: hash,
								publicOrigin: env.SERAKKI_PUBLIC_ORIGIN,
								persistFx: activePublication.activateFx,
							}),
				),
		};
		const dataContext = yield* Layer.build(ApplicationDataLayer(backend));
		return Context.add(Context.add(dataContext, CloudBackend, cloud), UserDataCdn, userDataCdn);
	}),
);

export const cloudRuntime = ManagedRuntime.make(CloudLayer);
