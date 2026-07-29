import React from "react";
import { createRoot } from "react-dom/client";
import "leaflet/dist/leaflet.css";
import "../app/globals.css";
import Home from "../app/page";
import { flightClips } from "../app/flight-data";

for (const clip of flightClips as unknown as Array<{ id: string; video: string }>) {
  clip.video = new URL(`media/${clip.id}.mp4`, window.location.href).href;
}

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <Home />
  </React.StrictMode>,
);
