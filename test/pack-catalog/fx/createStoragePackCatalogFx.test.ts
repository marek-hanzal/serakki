import { S3Client } from "@aws-sdk/client-s3";
import { Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createStoragePackCatalogFx } from "~/pack-catalog/fx/createStoragePackCatalogFx";

const source = {
	url: "https://public.example.test",
	endpoint: "https://storage.example.test",
	region: "de",
	bucket: "bucket",
	key: "fixture-readonly-password",
};

it("keeps every catalog client alive until its owning scope closes, then destroys each client", async () => {
	const destroyFn = vi.spyOn(S3Client.prototype, "destroy");
	const scope = Effect.runSync(Scope.make());
	try {
		await Effect.runPromise(
			createStoragePackCatalogFx([
				source,
				{
					...source,
					url: "https://premium.example.test",
				},
			]).pipe(Effect.provideService(Scope.Scope, scope)),
		);
		expect(destroyFn).not.toHaveBeenCalled();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
	expect(destroyFn).toHaveBeenCalledTimes(2);
	expect(destroyFn.mock.contexts[0]).not.toBe(destroyFn.mock.contexts[1]);
});

it("destroys an acquired catalog client when a later source rejects construction", async () => {
	const destroyFn = vi.spyOn(S3Client.prototype, "destroy");
	await expect(
		Effect.runPromise(
			createStoragePackCatalogFx([
				source,
				{
					...source,
					url: "https://premium.example.test/nested",
				},
			]).pipe(Effect.scoped),
		),
	).rejects.toBeDefined();
	expect(destroyFn).toHaveBeenCalledOnce();
});
