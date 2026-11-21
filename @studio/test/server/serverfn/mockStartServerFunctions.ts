// long-file: 424 lines; one Start test runtime: the mocked react-start modules, middleware/validator executor and function/route invokers share one handler registry and per-request AsyncLocalStorage.
import { ZodError } from "zod";
import { AsyncLocalStorage } from "node:async_hooks";
import { fromJSON, toJSONAsync } from "seroval";
import { vi } from "vitest";
import type { RegisteredRouter } from "@tanstack/react-router";
import type { z } from "zod";
import { Effect } from "effect";
import { readStudioLocalBackendFx } from "~studio/server/fx/readStudioLocalBackendFx";
import type { ServerHost } from "~/server/type/ServerHost";
import type { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";

type Handler = (input: {
	readonly data: unknown;
	readonly context: Record<string, unknown>;
}) => unknown;
interface RequestState {
	readonly serverHost?: ServerHost<StudioLocalBackend>;
	readonly request: Request;
	readonly headers: Headers;
	status?: number;
	router?: Promise<RegisteredRouter>;
}
interface Middleware {
	readonly options: {
		middleware?: Middleware[];
		validator?: z.ZodType;
		server?: (input: {
			request: Request;
			data: unknown;
			context: Record<string, unknown>;
			next: (value?: { context?: Record<string, unknown> }) => Promise<unknown>;
		}) => unknown;
	};
}
interface Entry {
	readonly handlerFn: Handler;
	readonly validator: z.ZodType | undefined;
	readonly middleware: Middleware[];
}
const state = vi.hoisted(
	(): {
		nextId: number;
		handlers: Map<string, Entry>;
		storage: AsyncLocalStorage<RequestState> | undefined;
	} => ({
		nextId: 0,
		handlers: new Map(),
		storage: undefined,
	}),
);
state.storage = new AsyncLocalStorage<RequestState>();

// Vitest does not run Start's build-time handler transform. This fixture executes declared
// native middleware/validators in Start's order; production smoke owns transport verification.
const executeHandlerFn = async (entry: Entry, input: unknown) => {
	const request = state.storage?.getStore()?.request;
	if (request === undefined) throw new Error("No test Start request.");
	const flattened: Middleware[] = [];
	const seen = new Set<Middleware>();
	const flattenFn = (middleware: Middleware) => {
		if (seen.has(middleware)) return;
		seen.add(middleware);
		for (const child of middleware.options.middleware ?? []) flattenFn(child);
		flattened.push(middleware);
	};
	for (const middleware of entry.middleware) flattenFn(middleware);
	let data = input;
	const runFn = async (index: number, context: Record<string, unknown>): Promise<unknown> => {
		const middleware = flattened[index];
		if (middleware === undefined)
			return entry.handlerFn({
				data: entry.validator === undefined ? data : entry.validator.parse(data),
				context,
			});
		if (middleware.options.validator !== undefined)
			data = middleware.options.validator.parse(data);
		const nextFn = (value: { context?: Record<string, unknown> } = {}) =>
			runFn(index + 1, {
				...context,
				...value.context,
			});
		return middleware.options.server === undefined
			? nextFn()
			: middleware.options.server({
					request,
					data,
					context,
					next: nextFn,
				});
	};
	return runFn(0, {
		serverHost: state.storage?.getStore()?.serverHost ?? {
			local: Effect.runSync(readStudioLocalBackendFx),
		},
	});
};

vi.mock("@tanstack/react-start", async (importOriginal) => ({
	createClientOnlyFn: (await importOriginal<typeof import("@tanstack/react-start")>())
		.createClientOnlyFn,
	getRouterInstance: () => {
		const current = state.storage?.getStore();
		if (current === undefined) throw new Error("No test Start request.");
		current.router ??= import("~studio/router").then(({ getRouter }) => getRouter());
		return current.router;
	},
	createMiddleware: () => {
		const middleware: Middleware = {
			options: {},
		};
		const builder = {
			options: middleware.options,
			middleware(value: Middleware[]) {
				middleware.options.middleware = value;
				return builder;
			},
			validator(value: z.ZodType) {
				middleware.options.validator = value;
				return builder;
			},
			inputValidator(value: z.ZodType) {
				middleware.options.validator = value;
				return builder;
			},
			server(value: NonNullable<Middleware["options"]["server"]>) {
				middleware.options.server = value;
				return builder;
			},
		};
		return builder;
	},
	createServerFn: (options: { readonly method?: string } = {}) => {
		let validator: z.ZodType | undefined;
		let middleware: Middleware[] = [];
		const builder = {
			middleware(value: Middleware[]) {
				middleware = value;
				return builder;
			},
			inputValidator(value: z.ZodType) {
				validator = value;
				return builder;
			},
			validator(value: z.ZodType) {
				validator = value;
				return builder;
			},
			handler(handlerFn: Handler) {
				const id = String(state.nextId++);
				const entry = {
					handlerFn,
					validator,
					middleware,
				};
				state.handlers.set(id, entry);
				return Object.assign(
					async (
						input: {
							readonly data?: unknown;
							readonly fetch?: typeof fetch;
							readonly signal?: AbortSignal;
							readonly headers?: HeadersInit;
						} = {},
					) => {
						if (state.storage?.getStore() !== undefined)
							return executeHandlerFn(entry, input.data);
						if (input.fetch === undefined)
							throw new Error(
								"A test server function needs its fixture fetch capability.",
							);
						const headers = new Headers(input.headers);
						headers.set("x-serakki-test-function", id);
						const form = input.data instanceof FormData;
						const response = await input.fetch(
							new Request(`http://localhost/__test/start/${id}`, {
								method: "POST",
								headers,
								signal: input.signal,
								body: form
									? input.data
									: JSON.stringify(await toJSONAsync(input.data)),
							}),
						);
						if (response.headers.get("x-serakki-test-raw") === "true") return response;
						if (!response.ok) throw response;
						const value = await response.json();
						return response.headers.get("x-serakki-test-serialized") === "true"
							? fromJSON(value)
							: value;
					},
					{
						method: options.method ?? "GET",
						url: `/__test/start/${id}`,
					},
				);
			},
		};
		return builder;
	},
}));

vi.mock("@tanstack/react-start/server", () => ({
	setResponseStatus: (status: number) => {
		const current = state.storage?.getStore();
		if (current === undefined) throw new Error("No test Start response.");
		current.status = status;
	},
	getRequest: () => {
		const request = state.storage?.getStore()?.request;
		if (request === undefined) throw new Error("No test Start request.");
		return request;
	},
	setResponseHeader: (name: string, value: string | string[]) => {
		const headers = state.storage?.getStore()?.headers;
		if (headers === undefined) throw new Error("No test Start response.");
		headers.delete(name);
		for (const part of Array.isArray(value)
			? value
			: [
					value,
				])
			headers.append(name, part);
	},
	getCookie: (name: string) =>
		state.storage
			?.getStore()
			?.request.headers.get("cookie")
			?.split(";")
			.map((part) => part.trim())
			.find((part) => part.startsWith(`${name}=`))
			?.slice(name.length + 1),
	setCookie: (
		name: string,
		value: string,
		options: {
			readonly path?: string;
			readonly maxAge?: number;
			readonly httpOnly?: boolean;
			readonly secure?: boolean;
			readonly sameSite?: string;
		},
	) => {
		const cookie = [
			`${name}=${encodeURIComponent(value)}`,
		];
		if (options.path) cookie.push(`Path=${options.path}`);
		if (options.maxAge !== undefined) cookie.push(`Max-Age=${options.maxAge}`);
		if (options.httpOnly) cookie.push("HttpOnly");
		if (options.secure) cookie.push("Secure");
		if (options.sameSite)
			cookie.push(
				`SameSite=${options.sameSite[0]?.toUpperCase()}${options.sameSite.slice(1)}`,
			);
		state.storage?.getStore()?.headers.append("Set-Cookie", cookie.join("; "));
	},
}));

const copyHeadersFn = (source: Headers, target: Headers) => {
	for (const [name, value] of source)
		if (name.toLowerCase() !== "set-cookie") target.append(name, value);
	for (const cookie of source.getSetCookie()) target.append("Set-Cookie", cookie);
};

export const invokeServerFunctionTestFn = async (
	serverFnFn: unknown,
	request: Request,
	data?: unknown,
	serverHost?: ServerHost<StudioLocalBackend>,
) => {
	const storage = state.storage;
	if (storage === undefined || typeof serverFnFn !== "function")
		throw new Error("Invalid Start test fixture.");
	const headers = new Headers();
	try {
		const value: unknown = await storage.run(
			{
				request,
				headers,
				serverHost,
			},
			() =>
				serverFnFn({
					data,
				}),
		);
		if (value instanceof Response) {
			copyHeadersFn(headers, value.headers);
			return value;
		}
		return Response.json(value === undefined ? null : value, {
			headers,
		});
	} catch (cause) {
		if (cause instanceof Response) {
			copyHeadersFn(headers, cause.headers);
			return cause;
		}
		return Response.json(
			{
				error: cause instanceof Error ? cause.message : String(cause),
			},
			{
				status: cause instanceof ZodError ? 400 : 500,
				headers,
			},
		);
	}
};

export const fetchServerFunctionTestFn = async (
	request: Request,
	serverHost?: ServerHost<StudioLocalBackend>,
) => {
	const entry = state.handlers.get(request.headers.get("x-serakki-test-function") ?? "");
	const storage = state.storage;
	if (entry === undefined || storage === undefined)
		return new Response(null, {
			status: 404,
		});
	const headers = new Headers();
	try {
		const body = request.headers.get("content-type")?.startsWith("multipart/form-data")
			? await request.formData()
			: fromJSON(await request.json());
		const value: unknown = await storage.run(
			{
				request,
				headers,
				serverHost,
			},
			() => executeHandlerFn(entry, body),
		);
		if (value instanceof Response) {
			value.headers.set("x-serakki-test-raw", "true");
			copyHeadersFn(headers, value.headers);
			return value;
		}
		headers.set("x-serakki-test-serialized", "true");
		return Response.json(await toJSONAsync(value), {
			headers,
		});
	} catch (cause) {
		if (cause instanceof Response) {
			copyHeadersFn(headers, cause.headers);
			return cause;
		}
		return Response.json(
			{
				error: cause instanceof Error ? cause.message : String(cause),
			},
			{
				status: cause instanceof ZodError ? 400 : 500,
				headers,
			},
		);
	}
};

const readPropertyFn = (value: unknown, key: string): unknown =>
	typeof value === "object" && value !== null ? Reflect.get(value, key) : undefined;

const readMiddlewareFn = (value: unknown): Middleware[] => (Array.isArray(value) ? value : []);

/** Invokes a registered native route with inherited and method-scoped middleware. */
export const invokeServerRouteTestFn = (
	route: unknown,
	request: Request,
	serverHost?: ServerHost<StudioLocalBackend>,
): Promise<Response> => {
	const middleware: Middleware[] = [];
	let currentRoute = route;
	while (currentRoute !== undefined) {
		const options = readPropertyFn(currentRoute, "options");
		middleware.unshift(
			...readMiddlewareFn(readPropertyFn(readPropertyFn(options, "server"), "middleware")),
		);
		const getParentRouteFn = readPropertyFn(options, "getParentRoute");
		currentRoute = typeof getParentRouteFn === "function" ? getParentRouteFn() : undefined;
	}
	const server = readPropertyFn(readPropertyFn(route, "options"), "server");
	const declared = readPropertyFn(server, "handlers");
	const handlers: unknown =
		typeof declared === "function"
			? declared({
					createHandlers: (value: unknown) => value,
				})
			: declared;
	const selected = readPropertyFn(handlers, request.method) ?? readPropertyFn(handlers, "ANY");
	const handlerFn =
		typeof selected === "function" ? selected : readPropertyFn(selected, "handler");
	if (typeof handlerFn !== "function")
		return Promise.resolve(
			new Response(null, {
				status: 405,
			}),
		);
	return invokeServerFunctionTestFn(
		() =>
			executeHandlerFn(
				{
					validator: undefined,
					middleware: [
						...middleware,
						...readMiddlewareFn(readPropertyFn(selected, "middleware")),
					],
					handlerFn: ({ context }) =>
						handlerFn({
							request,
							context,
							params: {},
							pathname: new URL(request.url).pathname,
							next: () => {
								throw new Error("Unexpected route continuation.");
							},
						}),
				},
				undefined,
			),
		request,
		undefined,
		serverHost,
	);
};
