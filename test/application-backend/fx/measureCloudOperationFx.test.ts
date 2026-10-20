import { it } from "@effect/vitest";
import { Console, Effect, Exit, Fiber } from "effect";
import { TestClock, TestConsole } from "effect/testing";
import { afterEach, expect, vi } from "vitest";
import { z } from "zod";
import { measureCloudOperationFx } from "~/application-backend/fx/measureCloudOperationFx";

const context = vi.hoisted(
	(): {
		value: unknown;
	} => ({
		value: undefined,
	}),
);
vi.mock("@tanstack/react-start", () => ({
	getGlobalStartContext: () => context.value,
}));

const recordSchema = z.object({
	message: z.object({
		event: z.literal("cloud.operation"),
		operation: z.string(),
		elapsedMs: z.number(),
		outcome: z.enum([
			"success",
			"failure",
			"interrupted",
		]),
		requestId: z.string().optional(),
		status: z.number().optional(),
	}),
});

afterEach(() => {
	context.value = undefined;
	vi.restoreAllMocks();
});

it.effect(
	"preserves a signed response and keeps its body and credentials out of operation logs",
	() =>
		Effect.gen(function* () {
			context.value = {
				cloudRequestId: "server-request-one",
				secret: "fixture-cookie",
			};
			const response = new Response("fixture-signed-url", {
				status: 429,
				headers: {
					"Set-Cookie": "fixture-cookie",
				},
			});
			const pending = yield* measureCloudOperationFx(
				"auth.request",
				Effect.sleep(37).pipe(Effect.as(response)),
			).pipe(Effect.annotateLogs("secret", "fixture-annotation"), Effect.forkChild);
			yield* TestClock.adjust(37);
			expect(yield* Fiber.join(pending)).toBe(response);
			expect(response.bodyUsed).toBe(false);
			expect(yield* TestConsole.logLines).toHaveLength(1);
			const serialized = String((yield* TestConsole.logLines)[0]);
			expect(serialized).not.toContain("fixture-");
		}),
);

it.effect("preserves a provider failure and omits its private payload from the timing log", () =>
	Effect.gen(function* () {
		const failure = new Error("fixture-private-provider-body");
		const pending = yield* measureCloudOperationFx(
			"stripe.catalog",
			Effect.sleep(83).pipe(Effect.andThen(Effect.fail(failure))),
		).pipe(Effect.exit, Effect.forkChild);
		yield* TestClock.adjust(83);
		expect(yield* Fiber.join(pending)).toEqual(Exit.fail(failure));
		const serialized = String((yield* TestConsole.logLines)[0]);
		expect(recordSchema.parse(JSON.parse(serialized)).message).toMatchObject({
			operation: "stripe.catalog",
			elapsedMs: 83,
			outcome: "failure",
		});
		expect(serialized).not.toContain("fixture-private-provider-body");
	}),
);

it.effect("retains the operation result when the console sink fails", () =>
	Effect.gen(function* () {
		const consoleService = yield* Console.Console;
		const result = yield* measureCloudOperationFx(
			"bunny.s3-sign",
			Effect.succeed("signed"),
		).pipe(
			Effect.provideService(Console.Console, {
				...consoleService,
				log: () => {
					throw new Error("sink unavailable");
				},
			}),
		);
		expect(result).toBe("signed");
	}),
);
