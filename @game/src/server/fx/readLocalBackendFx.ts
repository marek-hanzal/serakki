import { Effect } from "effect";
import { LocalBackend } from "~/server/service/LocalBackend";
import { LocalBackendKey } from "~/server/constant/LocalBackendKey";
export const readLocalBackendFx = Effect.sync((): LocalBackend | undefined =>
	Reflect.get(globalThis, LocalBackendKey),
);
