import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

// One .env at the repo root feeds both apps: expose its NEXT_PUBLIC_* values to Next.js.
const rootEnv = resolve(process.cwd(), "../.env");
if (existsSync(rootEnv)) {
  for (const line of readFileSync(rootEnv, "utf8").split("\n")) {
    const m = line.match(/^(NEXT_PUBLIC_[A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ] }];
  },
};
