import { serverFunctionResponseMiddleware } from "~/application-backend/middleware/serverFunctionResponseMiddleware";
import { createStart, createCsrfMiddleware } from "@tanstack/react-start";
/** The public document origin remains authoritative when Bunny forwards RPC to the technical Node origin. */
const csrfMiddleware = createCsrfMiddleware({
	filter: (ctx) => ctx.handlerType === "serverFn",
	origin: (origin, ctx) =>
		origin === (process.env.SERAKKI_APP_ORIGIN ?? new URL(ctx.request.url).origin),
});
export const startInstance = createStart(() => ({
	requestMiddleware: [
		serverFunctionResponseMiddleware,
		csrfMiddleware,
	],
}));
