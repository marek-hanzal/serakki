import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { expect, vi } from "vitest";
import { z } from "zod";
import { createWelcomeMailFx } from "~/authentication-mail/fx/createWelcomeMailFx";

const PayloadSchema = z.object({
	to: z.array(z.string()),
	html: z.string(),
	text: z.string(),
	attachments: z.array(
		z.object({
			filename: z.string(),
			content: z.string(),
		}),
	),
});

export const createFixtureFn = async () => {
	const fetchFn = vi.fn<typeof fetch>(async (input) => {
		expect(String(input)).toBe("https://api.resend.com/emails");
		return Response.json({
			id: "resend-welcome",
		});
	});
	const mail = await Effect.runPromise(
		createWelcomeMailFx({
			origin: "https://dev.serakki.test",
			assetOrigin: "https://cdn.dev.serakki.test",
			apiKey: "restricted-synthetic-key",
			sender: "auth@dev.serakki.test",
			name: "Serakki Dev",
			fetchFn,
		}),
	);
	const user = {
		id: randomUUID(),
		email: "player@example.test",
	};
	const readRequestFn = (index: number) => {
		const init = fetchFn.mock.calls[index][1];
		return {
			headers: new Headers(init?.headers),
			wire: String(init?.body),
			body: PayloadSchema.parse(JSON.parse(String(init?.body))),
		};
	};
	return {
		mail,
		user,
		fetchFn,
		readRequestFn,
	};
};
