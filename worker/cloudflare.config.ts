import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
	worker: {
		name: "motoakidev-profile",
		compatibilityDate: "2026-12-31",
		entrypoint,
		env: {
			PROFILE_RATE_LIMITER: bindings.rateLimit({
				namespace: "1001",
				simple: {
					limit: 60,
					period: 60,
				},
				scope: "global",
			}),
		},
		observability: {
			enabled: true,
			logs: {
				enabled: true,
			},
			traces: {
				enabled: true,
			},
		},
	},
});
