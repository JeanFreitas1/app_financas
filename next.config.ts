import type { NextConfig } from "next";
import { randomUUID } from "node:crypto";
import withSerwistInit from "@serwist/next";

// revision única por build p/ versionar o precache do /~offline.
// randomUUID e não `git rev-parse`: o build precisa funcionar fora de checkout git.
const revision = randomUUID();

const withSerwist = withSerwistInit({
  swSrc: "app/sw.ts",
  swDest: "public/sw.js",
  additionalPrecacheEntries: [{ url: "/~offline", revision }],
  disable: process.env.NODE_ENV === "development", // SW em dev envenena cache e atrapalha hot reload
});

const nextConfig: NextConfig = {};

export default withSerwist(nextConfig);
