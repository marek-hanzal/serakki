import { getMigrations } from "better-auth/db/migration";
import { Effect } from "effect";
import { createHostedAuthFx } from "~/authentication/fx/createHostedAuthFx";
import { createAuthOptionsFn } from "~/authentication/fn/createAuthOptionsFn";
import type { AuthMail } from "~/authentication-mail/service/AuthMail";
import { createTestPostgresFx } from "~test/support/fx/createTestPostgresFx";

export const origin = "https://dev.serakki.test";
export const secret = "native-auth-test-secret-at-least-32-characters";
export const callback = `${origin}/my/welcome`;

export const createFixtureFx = Effect.gen(function* () {
	const { database, pool } = yield* createTestPostgresFx({
		migrate: false,
	});
	yield* Effect.tryPromise(async () => {
		const { runMigrations: runMigrationsFn } = await getMigrations(
			createAuthOptionsFn({
				database,
			}),
		);
		await runMigrationsFn();
	});
	const messages: AuthMail.Message[] = [];
	const factory = createHostedAuthFx({
		database,
		origin,
		secret,
		sendFn: async (message) => {
			messages.push(message);
		},
	});
	const auth = yield* factory;
	const requestFn = (cookie = "") =>
		new Request(callback, {
			headers: {
				Cookie: cookie,
			},
		});
	const startFn = async (email = "player@example.test") => {
		const response = await Effect.runPromise(
			auth.requestFx(
				"sign-in/magic-link",
				new Request(`${origin}/api/auth/login`, {
					method: "POST",
					headers: {
						"Content-Type": "application/json",
						Origin: origin,
					},
					body: JSON.stringify({
						email,
						callbackURL: callback,
						newUserCallbackURL: callback,
						errorCallbackURL: `${origin}/register/link-expired`,
					}),
				}),
			),
		);
		return {
			response,
			message: messages.at(-1),
		};
	};
	const verifyFn = (message: AuthMail.Message, cookie = "") =>
		Effect.runPromise(
			auth.requestFx(
				"magic-link/verify",
				new Request(message.url, {
					headers: {
						Cookie: cookie,
					},
				}),
			),
		);
	const cookieFn = (response: Response) =>
		response.headers
			.getSetCookie()
			.map((value) => value.split(";")[0])
			.join("; ");
	return {
		auth,
		factory,
		database,
		pool,
		messages,
		requestFn,
		startFn,
		verifyFn,
		cookieFn,
	};
});
