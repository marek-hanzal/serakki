import type { BetterAuthOptions } from "better-auth";
import { magicLink } from "better-auth/plugins/magic-link";
import { admin } from "better-auth/plugins/admin";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import { createAuthMiddleware } from "better-auth/api";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { AuthMail } from "~/authentication-mail/service/AuthMail";

/** Runtime and deployment migrations share the exact Auth schema and plugin configuration. */
export const createAuthOptionsFn = ({
	database,
	origin,
	secret,
	origins = [],
	sendFn,
	admitFn,
}: {
	readonly database: Kysely<Database>;
	readonly origin?: string;
	readonly secret?: string;
	readonly origins?: readonly string[];
	readonly sendFn?: (message: AuthMail.Message) => Promise<void>;
	readonly admitFn?: (props: {
		readonly email: string;
		readonly signal?: AbortSignal;
	}) => Promise<void>;
}) =>
	({
		appName: "Serakki",
		baseURL: origin,
		basePath: "/api/auth",
		secret,
		database: {
			db: database,
			type: "postgres" as const,
			schemaName: "auth",
			transaction: true,
		},
		trustedOrigins: [
			...origins,
		],
		advanced: {
			cookiePrefix: "serakki",
			useSecureCookies: true,
			defaultCookieAttributes: {
				httpOnly: true,
				sameSite: "lax",
			},
			database: {
				generateId: "uuid",
			},
		},
		session: {
			cookieCache: {
				enabled: true,
				maxAge: 300,
				refreshCache: false,
			},
		},
		rateLimit: {
			// Email admission is atomic and shared; client-supplied IP headers are not trusted.
			enabled: false,
			storage: "database",
			modelName: "rate",
		},
		hooks: {
			before: createAuthMiddleware(async (context) => {
				if (
					context.path === "/sign-in/magic-link" &&
					typeof context.body?.email === "string"
				)
					await admitFn?.({
						email: context.body.email,
						signal: context.request?.signal,
					});
			}),
		},
		logger: {
			disabled: true,
		},
		telemetry: {
			enabled: false,
		},
		plugins: [
			admin({
				// Welcome grants user atomically with Terms; Auth creation grants no application role.
				defaultRole: "",
				adminRoles: [
					"root",
				],
				roles: {
					root: adminAc,
					user: userAc,
				},
			}),
			magicLink({
				expiresIn: 900,
				storeToken: "hashed",
				async sendMagicLink({ email, url, token }, context) {
					if (sendFn === undefined) throw new Error("Auth mail is unavailable.");
					await sendFn({
						email,
						url,
						token,
						signal: context?.request?.signal,
					});
				},
			}),
		],
	}) satisfies BetterAuthOptions;
