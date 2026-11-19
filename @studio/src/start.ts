import { serverFunctionResponseMiddleware } from "~studio/application-backend/middleware/serverFunctionResponseMiddleware";
import { createStart, createCsrfMiddleware } from "@tanstack/react-start";
const csrfMiddleware = createCsrfMiddleware({
	filter: (ctx) => ctx.handlerType === "serverFn",
	origin: (origin, ctx) => origin === new URL(ctx.request.url).origin,
});
export const startInstance = createStart(() => ({
	requestMiddleware: [
		serverFunctionResponseMiddleware,
		csrfMiddleware,
	],
}));

declare module "@tanstack/react-start" {
	interface Register {
		ssr: true;
		config: Awaited<ReturnType<typeof startInstance.getOptions>>;
	}
}
