import { Effect } from "effect";
import { LocalBackend } from "~/application-backend/service/LocalBackend";
import { LocalBackendKey } from "~/application-backend/constant/LocalBackendKey";
export const installLocalBackendFx = (backend: LocalBackend) =>
	Effect.sync(() => {
		Reflect.set(globalThis, LocalBackendKey, backend);
		return () => {
			if (Reflect.get(globalThis, LocalBackendKey) === backend)
				Reflect.deleteProperty(globalThis, LocalBackendKey);
		};
	});
