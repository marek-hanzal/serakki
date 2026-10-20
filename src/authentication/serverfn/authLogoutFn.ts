import { z } from "zod";
import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { cloudDocumentSessionMiddleware } from "~/authentication/middleware/cloudDocumentSessionMiddleware";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
const LogoutRequestSchema = z.strictObject({}).optional();

export const authLogoutFn = createServerFn({
	method: "POST",
})
	.validator(LogoutRequestSchema)
	.middleware([
		cloudDocumentSessionMiddleware,
	])
	.handler(async ({ context: { cloud, request } }) => {
		const response = await cloudRuntime.runPromise(
			cloud.auth.requestFx(
				"sign-out",
				new Request(new URL("/api/auth/logout", cloud.origin), {
					method: "POST",
					headers: {
						Cookie: request.headers.get("cookie") ?? "",
						Origin: cloud.origin,
						"Content-Type": "application/json",
					},
					body: "{}",
					signal: request.signal,
				}),
			),
		);
		if (response.headers.getSetCookie().length > 0)
			setResponseHeader("Set-Cookie", response.headers.getSetCookie());
		if (!response.ok)
			throw new Response("Sign out could not be completed.", {
				status: 503,
			});
	});
