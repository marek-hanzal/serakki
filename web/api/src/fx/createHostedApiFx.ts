import { createS3ProjectResourceStorageFx } from "~/project-authoring/fx/createS3ProjectResourceStorageFx";
import { writePostgresGameIncidentFx } from "~/game-incident/fx/writePostgresGameIncidentFx";
import { createPostgresHostedPublicationFx } from "~/hosted-publication/fx/createPostgresHostedPublicationFx";
import { activateHostedPublicationFx } from "~/hosted-publication/fx/activateHostedPublicationFx";
import { HostedPublicationAdmissionError } from "~/hosted-publication/error/HostedPublicationAdmissionError";
import { Effect } from "effect";
import { Pool } from "pg";
import { Kysely, PostgresDialect } from "kysely";
import type { Database } from "~/database/type/Database";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import { HostedPublicationSchema } from "~/hosted-publication/schema/HostedPublicationSchema";
import { ProjectDataApi } from "~/project-authoring/http/ProjectDataApi";
import { GameApi, type GameApiEnvironment } from "~/game-catalog/http/GameApi";
import { SaveApi, type SaveApiEnvironment } from "~/game-persistence/http/SaveApi";
import {
	PreferenceApi,
	type PreferenceApiEnvironment,
} from "~/application-backend/http/PreferenceApi";
import {
	DiagnosticsApi,
	type DiagnosticsApiEnvironment,
} from "~/application-backend/http/DiagnosticsApi";
import { createPostgresProjectRepositoryFx } from "~/project-authoring/fx/createPostgresProjectRepositoryFx";
import { createPostgresGameSaveStorageFx } from "~/game-persistence/fx/createPostgresGameSaveStorageFx";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import type { DiagnosticLog } from "~/application-diagnostics/service/DiagnosticLog";
import { createPostgresPreferencesFx } from "~/application-settings/fx/createPostgresPreferencesFx";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";
import { createHostedAuthApiFx } from "~/authentication/http/createHostedAuthApiFx";
import { createRegistrationApiFx } from "~/registration/http/createRegistrationApiFx";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import { readUserLicenseGrantsFx } from "~/license/fx/readUserLicenseGrantsFx";

declare const __SERAKKI_TERMS_VERSION__: string;

interface Environment {
	readonly Variables: ProjectDataApi.Env["Variables"] &
		GameApiEnvironment["Variables"] &
		SaveApiEnvironment["Variables"] &
		PreferenceApiEnvironment["Variables"] &
		DiagnosticsApiEnvironment["Variables"] & {
			readonly user: AuthenticatedUserSchema.Type;
		};
}

/** A hosted Fetch composition shares connection resources, while every accepted value lives in PostgreSQL/S3. */
export const createHostedApiFx = Effect.fn("createHostedApiFx")(function* ({
	publication: candidate,
	publicationHash,
	runPromiseFn,
}: {
	readonly publication: unknown;
	readonly publicationHash: string;
	readonly runPromiseFn: <A, E>(
		operation: Effect.Effect<A, E, never>,
		options?: Effect.RunOptions,
	) => Promise<A>;
}) {
	yield* Effect.try(() => HostedPublicationSchema.parse(candidate));
	yield* Effect.try(() =>
		z
			.string()
			.regex(/^[a-f0-9]{64}$/)
			.parse(publicationHash),
	);
	const env = process.env;
	const catalog = yield* createStoragePackCatalogFx(
		yield* Effect.try(() => JSON.parse(env.SERAKKI_CATALOG_STORAGE ?? "[]")),
	);
	const origins = new Set(
		[
			env.SERAKKI_MY_ORIGIN,
			env.SERAKKI_GAME_ORIGIN,
			env.SERAKKI_STUDIO_ORIGIN,
		].filter((origin): origin is string => origin !== undefined && origin.length > 0),
	);
	const pool = new Pool({
		connectionString: env.DATABASE_URL,
		max: 4,
		connectionTimeoutMillis: 5_000,
		idleTimeoutMillis: 10_000,
	});
	pool.on("error", (error) =>
		console.error("Serakki PostgreSQL connection failed.", error.message),
	);
	const database = new Kysely<Database>({
		dialect: new PostgresDialect({
			pool,
		}),
	});
	const resourceStorage = yield* createS3ProjectResourceStorageFx({
		endpoint: env.S3_ENDPOINT,
		region: env.S3_REGION ?? "de",
		bucket: env.S3_BUCKET,
		accessKeyId: env.S3_ACCESS_KEY_ID,
		secretAccessKey: env.S3_SECRET_ACCESS_KEY,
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
	const servicesFx = Effect.gen(function* () {
		if (!env.DATABASE_URL)
			return yield* Effect.fail(
				new Error("DATABASE_URL is required for hosted persistence."),
			);
		const projects = yield* createPostgresProjectRepositoryFx({
			database,
			publishResourceFx: resourceStorage.publishFx,
		});
		const saves = yield* createPostgresGameSaveStorageFx({
			database,
		});
		const preferences = yield* createPostgresPreferencesFx(database);
		const activePublication = yield* createPostgresHostedPublicationFx(database);

		return {
			projects,
			saves,
			preferences,
			activePublication,
		};
	});
	// This promise retains initialized capabilities only; project/save reads always return to the database.
	let servicesPromise: Promise<Effect.Success<typeof servicesFx>> | undefined;
	const servicesFn = () => {
		servicesPromise ??= runPromiseFn(servicesFx).catch((error: unknown) => {
			servicesPromise = undefined;
			throw error;
		});
		return servicesPromise;
	};
	const app = new Hono<Environment>();
	app.onError((error, context) => {
		console.error("Serakki API request failed.", error.message);
		return context.json(
			{
				error: "The hosted operation could not be completed.",
			},
			503,
		);
	});
	app.get("/", (context) => context.text("Serakki API"));
	app.get("/api", (context) => context.text("Serakki API"));
	app.get("/health", (context) =>
		context.json({
			status: "ok",
		}),
	);
	app.use(
		"/api/*",
		cors({
			origin: (origin) => (origins.has(origin) ? origin : ""),
			credentials: true,
			allowMethods: [
				"GET",
				"POST",
				"OPTIONS",
			],
			allowHeaders: [
				"Content-Type",
				"x-serakki-client",
				"x-serakki-generation",
			],
		}),
	);
	const auth = yield* createHostedAuthFx({
		authBaseUrl: env.NEON_AUTH_BASE_URL,
		cookieSecret: env.SERAKKI_AUTH_SECRET,
		apiOrigin: env.SERAKKI_API_ORIGIN,
	});
	app.use("/api/*", async (context, next) => {
		context.header("Cache-Control", "no-store");
		context.header("Referrer-Policy", "no-referrer");
		context.header("X-Content-Type-Options", "nosniff");
		context.header("X-Frame-Options", "DENY");
		context.header(
			"Content-Security-Policy",
			"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
		);
		const origin = context.req.header("origin");
		if (
			(origin !== undefined && !origins.has(origin)) ||
			(context.req.method === "POST" && origin === undefined)
		) {
			return context.json(
				{
					error: "Request origin is not allowed.",
				},
				403,
			);
		}
		await next();
	});
	app.route(
		"/api/auth",
		yield* createHostedAuthApiFx({
			auth,
			database,
			myOrigin: env.SERAKKI_MY_ORIGIN,
			apiOrigin: env.SERAKKI_API_ORIGIN,
			origins: [
				...origins,
			],
			runPromiseFn,
		}),
	);
	app.route(
		"/api/registration",
		yield* createRegistrationApiFx({
			database,
			authBaseUrl: env.NEON_AUTH_BASE_URL,
			cookieSecret: env.SERAKKI_AUTH_SECRET,
			myOrigin: env.SERAKKI_MY_ORIGIN,
			apiOrigin: env.SERAKKI_API_ORIGIN,
			termsVersion: __SERAKKI_TERMS_VERSION__,
			runPromiseFn,
		}),
	);
	// Media delivery remains public alongside Pack assets until renewable resource grants are introduced.
	app.get(
		"/api/media/editor",
		zValidator(
			"query",
			z.strictObject({
				projectId: JsonIdSchema,
				resourceUid: JsonIdSchema,
				version: z.string().min(1),
			}),
		),
		async (context) => {
			const { projects } = await servicesFn();
			const location = await runPromiseFn(
				projects.readResourceLocationFx(context.req.valid("query")),
			);
			if (location === null) return context.notFound();
			context.header("Cache-Control", "no-store");
			return context.redirect(
				await runPromiseFn(resourceStorage.resolveUrlFx(location)),
				307,
			);
		},
	);
	app.use("/api/*", async (context, next) => {
		const admission = await runPromiseFn(
			auth.readSessionFx(context.req.raw).pipe(Effect.result),
		);
		if (admission._tag === "Failure")
			return context.json(
				{
					error:
						admission.failure.reason === "session"
							? "Sign in to continue."
							: "Authentication is currently unavailable.",
				},
				admission.failure.reason === "session" ? 401 : 503,
			);
		for (const cookie of admission.success.cookies)
			context.header("Set-Cookie", cookie, {
				append: true,
			});
		context.set("user", admission.success.user);
		await next();
	});
	app.post("/api/client/open", (context) => context.json(null));
	app.post("/api/client/close", (context) => context.json(null));
	app.get("/api/licenses", async (context) => {
		const grants = await runPromiseFn(
			readUserLicenseGrantsFx({
				database,
				user: context.get("user").id,
			}),
			{
				signal: context.req.raw.signal,
			},
		);
		return context.json(grants);
	});
	app.get(
		"/api/catalog",
		zValidator(
			"query",
			z.strictObject({
				url: z.url(),
			}),
		),
		async (context) => {
			context.header("Cache-Control", "no-store");
			const result = await runPromiseFn(
				catalog.readFx(context.req.valid("query").url).pipe(Effect.result),
				{
					signal: context.req.raw.signal,
				},
			);
			if (result._tag === "Failure")
				return context.json(
					{
						error: result.failure.message,
					},
					result.failure.reason === "source" ? 400 : 503,
				);
			return context.json(result.success);
		},
	);
	app.use("/api/*", async (context, next) => {
		const { projects, saves, preferences, activePublication } = await servicesFn();
		context.set("runPromiseFn", runPromiseFn);
		context.set("clientId", context.req.header("x-serakki-client") ?? "");
		context.set("clientGeneration", undefined);
		context.set("isClientActiveFn", () => true);
		context.set("editorProjects", {
			type: "unavailable",
			message: "Native build and directory operations are unavailable in the hosted Editor.",
		});
		context.set("projectBackend", {
			ownership: {
				type: "ready",
				repository: projects,
			},
			diagnostics,
			runPromiseFn,
			awaitIdleFx: projects.awaitIdleFx,
			notifyProjectChangedFn: () => {},
		});
		context.set("games", {
			listFx: activePublication.listGamesFx,
			readFx: activePublication.readGameFx,

			importFx: () =>
				Effect.fail(
					new Error(
						"Native game directory registration is unavailable in the hosted Game.",
					),
				),
			removeFx: () => Effect.fail(new Error("Published bundled games cannot be removed.")),
			releaseResourcesFx: () => Effect.void,
		});
		context.set("saves", saves);
		context.set("appearancePreferences", preferences.appearancePreferences);
		context.set("cheatPreferences", preferences.cheatPreferences);
		context.set("soundPreferences", preferences.soundPreferences);
		context.set("launcherPreferences", preferences.launcherPreferences);
		context.set("diagnostics", diagnostics);
		context.set("writeIncidentFx", (incident) =>
			writePostgresGameIncidentFx({
				database,
				incident,
			}),
		);
		await next();
	});
	app.post(
		"/api/publication/activate",
		zValidator(
			"json",
			z.strictObject({
				hash: z.string().regex(/^[a-f0-9]{64}$/),
			}),
		),
		async (context) => {
			const { activePublication } = await servicesFn();
			return runPromiseFn(
				activateHostedPublicationFx({
					candidate,
					expectedHash: publicationHash,
					requestedHash: context.req.valid("json").hash,
					publicOrigin: env.SERAKKI_PUBLIC_ORIGIN,
					persistFx: activePublication.activateFx,
				}).pipe(
					Effect.match({
						onSuccess: () =>
							context.json({
								hash: publicationHash,
							}),
						onFailure: (error) => {
							if (error instanceof HostedPublicationAdmissionError)
								return context.json(
									{
										error: error.message,
									},
									error.reason === "candidate-mismatch" ? 409 : 424,
								);
							throw error;
						},
					}),
				),
			);
		},
	);

	app.route("/api/projects", ProjectDataApi);
	app.route("/api", GameApi);
	app.route("/api", SaveApi);
	app.route("/api", PreferenceApi);
	app.route("/api", DiagnosticsApi);

	return app;
});
