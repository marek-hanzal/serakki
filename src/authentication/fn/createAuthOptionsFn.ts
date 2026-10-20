import type { BetterAuthOptions } from "better-auth";
import { emailOTP } from "better-auth/plugins/email-otp";
import { admin } from "better-auth/plugins/admin";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { EmailOtp } from "../constant/EmailOtp";

/** Runtime and deployment migrations share the exact Auth schema and plugin configuration. */
export const createAuthOptionsFn = ({
	database,
	origin,
	secret,
	origins = [],
}: {
	readonly database: Kysely<Database>;
	readonly origin?: string;
	readonly secret?: string;
	readonly origins?: readonly string[];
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
			expiresIn: 60 * 60 * 24 * 7,
			updateAge: 0,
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
			emailOTP({
				otpLength: EmailOtp.length,
				expiresIn: EmailOtp.expires,
				allowedAttempts: EmailOtp.attempts,
				storeOTP: "hashed",
				// The plugin swallows delivery failures. HostedAuth mints server-side and awaits AuthMail instead.
				async sendVerificationOTP() {
					throw new Error("OTP delivery belongs to HostedAuth.");
				},
			}),
		],
	}) satisfies BetterAuthOptions;
