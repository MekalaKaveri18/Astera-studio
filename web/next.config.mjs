import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Pin the project root: a stray package-lock.json in the home folder confuses Next's root detection.
  turbopack: { root: here },
};

export default nextConfig;
