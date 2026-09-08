import { defineConfig, devices } from "@playwright/test";
import os from "node:os";
import path from "node:path";

// Saída FORA do projeto: gravar trace/screenshot dentro da árvore dispara o watcher do
// `next dev`, que recompila e re-renderiza os Server Components em loop durante o teste.
const OUT = path.join(os.tmpdir(), "app-financas-e2e");

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: path.join(OUT, "report") }]],
  outputDir: path.join(OUT, "results"),
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } }, grepInvert: /@mobile|@visual/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/, grepInvert: /@visual/ },
    // capturas de revisão visual: só sob demanda (`npm run e2e:visual`)
    ...(process.env.E2E_VISUAL ? [{ name: "visual", use: { ...devices["Desktop Chrome"] }, grep: /@visual/ }] : []),
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000/login",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
