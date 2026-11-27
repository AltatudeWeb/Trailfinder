"use strict";

const statusMessage = document.querySelector("#status");
const search = document.querySelector("#search");
const filter = document.querySelector("#filter");
const results = document.querySelector("#results");
const minimumZoom = 12;

function addTrailButton(trail, onSelect = () => {}) {
  const item = document.createElement("li");
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = trail.name;
  button.className = "trail-card";
  if (trail.image) {
    const photo = document.createElement("img");
    photo.src = trail.image;
    photo.alt = "";
    photo.loading = "lazy";
    button.prepend(photo);
  }
  const region = document.createElement("small");
  region.textContent = trail.region;
  button.append(region);
  button.addEventListener("click", () => {
    onSelect();
    showTrail(trail);
  });
  item.append(button);
  results.append(item);
}

function showFeatured(map) {
  for (const trail of featuredTrails) {
    addTrailButton(trail, () => map?.setView(trail.center, 14));
  }
}

if (window.L) initialize();
else {
  statusMessage.textContent = "Map unavailable. Explore featured trails below.";
  showFeatured();
}

function initialize() {
  const map = L.map("map", { worldCopyJump: true }).setView([40.02, -105.3], minimumZoom);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
  }).addTo(map);
  const lines = L.layerGroup().addTo(map);
  for (const trail of featuredTrails) {
    const marker = L.circleMarker(trail.center, {
      radius: 9, color: "#fff", weight: 3, fillColor: "#bd480c", fillOpacity: 1
    }).addTo(map);
    const label = document.createElement("button");
    label.type = "button";
    label.className = "map-trail-label";
    label.textContent = trail.name;
    L.DomEvent.disableClickPropagation(label);
    label.addEventListener("click", () => showTrail(trail));
    marker.bindTooltip(label, { permanent: true, direction: "top", offset: [0, -10], className: "trail-tooltip", interactive: true });
    marker.on("click", () => showTrail(trail));
  }
  let trails = [];
  let request;

  function render() {
    const term = filter.value.trim().toLocaleLowerCase();
    const matches = trails.filter(trail => trail.name.toLocaleLowerCase().includes(term));
    lines.clearLayers();
    results.replaceChildren();

    for (const trail of matches) {
      L.polyline(trail.segments, { color: "#fff", weight: 10, opacity: 1, interactive: false }).addTo(lines);
      const route = L.polyline(trail.segments, { color: "#a93c08", weight: 6, opacity: 1 }).addTo(lines);
      route.on("click", () => showTrail(trail));
      addTrailButton(trail, () => map.fitBounds(route.getBounds(), { padding: [36, 36], maxZoom: 16 }));
    }

    statusMessage.textContent = trails.length
      ? `${matches.length} of ${trails.length} routes shown for the last searched area.`
      : "No mapped hiking or walking routes were found in this area. Explore featured trails below.";
    if (!trails.length) showFeatured(map);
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
      const response = await fetch("https://overpass.private.coffee/api/interpreter?" + new URLSearchParams({ data: query }), {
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
        : "The trail service is unavailable. You can still explore the featured trails below.";
    } finally {
      clearTimeout(timeout);
      request = undefined;
      search.disabled = map.getZoom() < minimumZoom;
      filter.disabled = !trails.length;
    }
  });
  search.disabled = false;
  statusMessage.textContent = "Featured trails. Search the visible map for more.";
  showFeatured(map);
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
    id: `osm:${element.id}`,
    name: element.tags?.name || element.tags?.ref || "Unnamed route",
    region: element.tags?.route === "foot" ? "Mapped walking route" : "Mapped hiking route",
    description: element.tags?.description || [
      "This OpenStreetMap route preview shows the section in the searched area.",
      element.tags?.distance ? `Mapped distance: ${element.tags.distance}.` : "",
      element.tags?.operator ? `Route operator: ${element.tags.operator}.` : ""
    ].filter(Boolean).join(" "),
    url: `https://www.openstreetmap.org/relation/${element.id}`,
    segments
  };
}
