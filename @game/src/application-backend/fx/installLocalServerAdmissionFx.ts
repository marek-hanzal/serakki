import { Effect } from "effect";
import { type LocalServerAdmission } from "~/application-backend/service/LocalServerAdmission";
import { LocalServerAdmissionKey } from "~/application-backend/constant/LocalServerAdmissionKey";
export const installLocalServerAdmissionFx = (admission: LocalServerAdmission) =>
	Effect.sync(() => {
		Reflect.set(globalThis, LocalServerAdmissionKey, admission);
		return () => {
			if (Reflect.get(globalThis, LocalServerAdmissionKey) === admission)
				Reflect.deleteProperty(globalThis, LocalServerAdmissionKey);
		};
	});
