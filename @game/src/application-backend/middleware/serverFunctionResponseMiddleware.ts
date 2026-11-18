import { createMiddleware } from "@tanstack/react-start";

/** Response metadata belongs to the actual RPC Response, including native raw rejections. */
export const serverFunctionResponseMiddleware = createMiddleware().server(
	async ({ next: nextFn, handlerType }) => {
		const result = await nextFn();
		if (handlerType === "serverFn") {
			result.response.headers.set("Cache-Control", "no-store");
			result.response.headers.set("Referrer-Policy", "no-referrer");
		}
		return result;
	},
);
