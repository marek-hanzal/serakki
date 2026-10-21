import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { createWelcomeMailFx } from "~/authentication-mail/fx/createWelcomeMailFx";

it("delivers the four canonical legal files unchanged and retries with the same account key and message", async () => {
	const fetchFn = vi.fn<typeof fetch>(async () =>
		Response.json({
			id: "synthetic-welcome",
		}),
	);
	fetchFn.mockResolvedValueOnce(
		new Response(null, {
			status: 503,
		}),
	);
	const mail = await Effect.runPromise(
		createWelcomeMailFx({
			origin: "https://dev.serakki.test",
			apiKey: "synthetic-key",
			sender: "auth@dev.serakki.test",
			name: "Serakki Dev",
			fetchFn,
		}),
	);
	const user = {
		id: "account-one",
		email: "player@example.test",
	};
	await Effect.runPromise(mail.sendFx(user));
	expect(fetchFn).toHaveBeenCalledTimes(2);
	const first = fetchFn.mock.calls[0];
	const retry = fetchFn.mock.calls[1];
	expect(String(first[0])).toBe("https://api.resend.com/emails");
	expect(retry[1]?.body).toBe(first[1]?.body);
	const key = new Headers(first[1]?.headers).get("Idempotency-Key");
	expect(key).toMatch(/^welcome\/[a-f0-9]{64}$/);
	expect(new Headers(retry[1]?.headers).get("Idempotency-Key")).toBe(key);
	const payload = z
		.object({
			to: z.array(z.string()),
			html: z.string(),
			text: z.string(),
			attachments: z.array(
				z.object({
					filename: z.string(),
					content: z.string(),
				}),
			),
		})
		.parse(JSON.parse(String(first[1]?.body)));
	expect(payload.to).toEqual([
		user.email,
	]);
	expect(payload.attachments.map(({ filename }) => filename).sort()).toEqual([
		"EULA.md",
		// @PLAYTEST Update the attachment expectation together with new-account legal delivery at phase exit.
		"PLAYTEST.md",
		"PRIVACY.md",
		"TERMS.md",
	]);
	for (const attachment of payload.attachments) {
		expect(Buffer.from(attachment.content, "base64")).toEqual(
			await readFile(attachment.filename),
		);
	}
	await Effect.runPromise(mail.sendFx(user));
	expect(new Headers(fetchFn.mock.calls[2][1]?.headers).get("Idempotency-Key")).toBe(key);
	expect(fetchFn.mock.calls[2][1]?.body).toBe(first[1]?.body);
});
