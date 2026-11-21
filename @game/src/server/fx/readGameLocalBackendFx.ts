import { Effect } from "effect";
import type { GameLocalBackend } from "~/server/service/GameLocalBackend";
import { GameLocalBackendBrand } from "~/server/constant/GameLocalBackendBrand";
import { LocalBackendKey } from "~/server/constant/LocalBackendKey";
/** Another application's backend in the shared slot reads as absent. */
export const readGameLocalBackendFx = Effect.sync((): GameLocalBackend | undefined => {
	const local = Reflect.get(globalThis, LocalBackendKey);
	return local?.[GameLocalBackendBrand] === true ? local : undefined;
});
