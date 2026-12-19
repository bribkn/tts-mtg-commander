import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    images: {
        remotePatterns: [
            {
                protocol: "https",

                hostname: "cards.scryfall.io",

                pathname: "/**",
            },

            {
                protocol: "https",

                hostname: "i.pinimg.com",

                pathname: "/**",
            },
        ],
    },
};

export default nextConfig;
