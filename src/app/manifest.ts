import type { MetadataRoute } from "next";

/** Lets people install Flow as an app on their phone or computer. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Flow by Regwell",
    short_name: "Flow",
    description: "Plan, track and run your team's work.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    background_color: "#f3efe6",
    theme_color: "#000000",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "My work", url: "/my-work" },
      { name: "Home", url: "/home" },
    ],
  };
}
