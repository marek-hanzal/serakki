import { Effect } from "effect";
import { type LocalServerAdmission } from "~studio/application-backend/service/LocalServerAdmission";
import { LocalServerAdmissionKey } from "~studio/application-backend/constant/LocalServerAdmissionKey";
export const installLocalServerAdmissionFx = (admission: LocalServerAdmission) =>
	Effect.sync(() => {
		Reflect.set(globalThis, LocalServerAdmissionKey, admission);
		return () => {
			if (Reflect.get(globalThis, LocalServerAdmissionKey) === admission)
				Reflect.deleteProperty(globalThis, LocalServerAdmissionKey);
		};
	});
