import raycastConfig from "@raycast/eslint-config";

export default [{ ignores: [".test-dist/**", "dist/**", "raycast-env.d.ts"] }, ...raycastConfig];
