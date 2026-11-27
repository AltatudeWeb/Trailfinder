"use strict";

const statusMessage = document.querySelector("#status");
const search = document.querySelector("#search");
const filter = document.querySelector("#filter");
const results = document.querySelector("#results");
const minimumZoom = 12;

if (window.L) initialize();
else statusMessage.textContent = "The map library could not load. Check your connection and reload.";

function initialize() {
  const map = L.map("map", { worldCopyJump: true }).setView([40.02, -105.3], minimumZoom);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
  }).addTo(map);
  const lines = L.layerGroup().addTo(map);
  let trails = [];
  let request;

  function render() {
    const term = filter.value.trim().toLocaleLowerCase();
    const matches = trails.filter(trail => trail.name.toLocaleLowerCase().includes(term));
    lines.clearLayers();
    results.replaceChildren();

    for (const trail of matches) {
      const route = L.polyline(trail.segments, { color: "#17664a", weight: 4 }).addTo(lines);
      const title = document.createElement("a");
      title.textContent = trail.name;
      title.href = trail.url;
      title.target = "_blank";
      title.rel = "noopener noreferrer";
      route.bindPopup(title);

      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = trail.name;
      button.addEventListener("click", () => route.openPopup());
      item.append(button);
      results.append(item);
    }

    statusMessage.textContent = trails.length
      ? `${matches.length} of ${trails.length} routes shown for the last searched area.`
      : "No mapped hiking or walking routes were found in this area.";
  }

  map.on("zoomend", () => {
    search.disabled = Boolean(request) || map.getZoom() < minimumZoom;
    search.textContent = map.getZoom() < minimumZoom ? "Zoom in to search" : "Search this map area";
  });
  document.querySelectorAll("[data-location]").forEach(button => {
    button.addEventListener("click", () => map.setView(button.dataset.location.split(",").map(Number), minimumZoom));
  });
  document.querySelector("#locate").addEventListener("click", () => {
    map.locate({ setView: true, maxZoom: 14, timeout: 10000 });
  });
  map.on("locationerror", () => {
    statusMessage.textContent = "Location is unavailable. Pan the map or choose a starting area.";
  });
  filter.addEventListener("input", render);
  search.addEventListener("click", async () => {
    const bounds = map.getBounds();
    const area = [
      Math.max(-90, bounds.getSouth()),
      L.Util.wrapNum(bounds.getWest(), [-180, 180], true),
      Math.min(90, bounds.getNorth()),
      L.Util.wrapNum(bounds.getEast(), [-180, 180], true)
    ].map(value => value.toFixed(5)).join(",");
    const query = `[out:json][timeout:20];relation["type"="route"]["route"~"^(hiking|foot)$"](${area});out geom(${area});`;
    request = new AbortController();
    const timeout = setTimeout(() => request.abort(), 30000);
    search.disabled = true;
    filter.disabled = true;
    statusMessage.textContent = "Looking for trails…";

    try {
      const response = await fetch("https://overpass-api.de/api/interpreter?" + new URLSearchParams({ data: query }), {
        signal: request.signal
      });
      if (!response.ok) throw new Error(`Overpass returned ${response.status}`);
      const data = await response.json();
      if (data.remark || !Array.isArray(data.elements)) throw new Error("Incomplete trail response");
      trails = data.elements.map(toTrail).filter(trail => trail.segments.length);
      filter.value = "";
      render();
    } catch {
      statusMessage.textContent = trails.length
        ? "The trail service is unavailable. Previous results are still shown."
        : "The trail service is unavailable. Try again in a moment or zoom in further.";
    } finally {
      clearTimeout(timeout);
      request = undefined;
      search.disabled = map.getZoom() < minimumZoom;
      filter.disabled = !trails.length;
    }
  });
  search.disabled = false;
  statusMessage.textContent = "Search this map area to load trails.";
}

function toTrail(element) {
  const segments = [];
  for (const member of element.members || []) {
    if (member.type !== "way" || !member.geometry) continue;
    let segment = [];
    for (const point of member.geometry) {
      if (point && Number.isFinite(point.lat) && Number.isFinite(point.lon)) {
        segment.push([point.lat, point.lon]);
      } else {
        if (segment.length > 1) segments.push(segment);
        segment = [];
      }
    }
    if (segment.length > 1) segments.push(segment);
  }
  return {
    name: element.tags?.name || element.tags?.ref || "Unnamed route",
    url: `https://www.openstreetmap.org/relation/${element.id}`,
    segments
  };
}
