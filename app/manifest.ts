import type { MetadataRoute } from "next";

/** Lets phones and tablets install the harness to the home screen
 *  (Chrome needs an https origin for a full-screen install). */
export default function manifest(): MetadataRoute.Manifest {
	return {
		name: "Language Harness",
		short_name: "Language",
		description: "A language tutor agent with a memory.",
		start_url: "/",
		display: "standalone",
		background_color: "#141414",
		theme_color: "#141414",
		icons: [
			{ src: "/icon-192.png", sizes: "192x192", type: "image/png" },
			{ src: "/icon-512.png", sizes: "512x512", type: "image/png" },
		],
	};
}
