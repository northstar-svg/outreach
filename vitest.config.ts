import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Vitest 5 removed `environmentMatchGlobs`, so environments are split into
// projects by file pattern:
//  - node:  API/unit tests, `tests/**/*.test.ts`
//  - jsdom: component tests (React Testing Library), `tests/**/*.test.tsx`
export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: ["tests/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "jsdom",
          environment: "jsdom",
          include: ["tests/**/*.test.tsx"],
          setupFiles: ["tests/setup-jsdom.ts"],
        },
      },
    ],
  },
});
