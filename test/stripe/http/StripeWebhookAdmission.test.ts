import { expect, it, vi } from "vitest";
import { createCloudFixtureFn } from "~test/authentication/http/CloudServerFns.test/fixture";
import { invokeServerRouteTestFn } from "~test/application-backend/serverfn/mockStartServerFunctions";
import { secret, webhookRequestFn } from "./MiniCheckout.test/fixture";

it("rejects invalid signatures, expired timestamps and changed raw bytes before Customer lookup or synchronization", async () => {
	vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
	vi.stubEnv("STRIPE_API_KEY", "fixture-private-stripe-key");
	const fixture = await createCloudFixtureFn();
	const { CloudBackend } = await import("~/application-backend/service/CloudBackend");
	const cloud = await fixture.runtime.runPromise(CloudBackend);
	const queryFn = vi
		.spyOn(cloud.database.getExecutor(), "executeQuery")
		.mockRejectedValue(new Error("Signature rejection must precede SQL."));
	const fetchFn = vi.fn<typeof fetch>(async () => {
		throw new Error("Signature rejection must precede Stripe I/O.");
	});
	vi.stubGlobal("fetch", fetchFn);
	await import("~/_route");
	const { Route } = await import("~/@routes/api/stripe/webhook");
	const signed = webhookRequestFn();
	const tampered = new Request(signed.url, {
		method: "POST",
		headers: signed.headers,
		body: `${await signed.text()} `,
	});
	for (const request of [
		webhookRequestFn({
			signature: `t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}`,
		}),
		webhookRequestFn({
			timestamp: Math.floor(Date.now() / 1000) - 301,
		}),
		tampered,
	]) {
		const response = await invokeServerRouteTestFn(Route, request);
		expect(response.status).toBe(400);
	}
	const ignored = await invokeServerRouteTestFn(
		Route,
		webhookRequestFn({
			type: "fixture.ignored",
		}),
	);
	expect(ignored.status).toBe(200);
	expect(queryFn).not.toHaveBeenCalled();
	expect(fetchFn).not.toHaveBeenCalled();
});
