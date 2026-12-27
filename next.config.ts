import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep canonical/hreflang in the initial <head> for crawlers that don't process streamed metadata.
  htmlLimitedBots: /.*/,
};

export default nextConfig;
