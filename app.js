"use strict";

const statusMessage = document.querySelector("#status");
const search = document.querySelector("#search");
const filter = document.querySelector("#filter");
const results = document.querySelector("#results");
const minimumZoom = 12;
const nearbyRadius = 5000;
const trailEndpoints = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter"
];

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
  region.textContent = Number.isFinite(trail.distance)
    ? `${trail.region} · ~${(trail.distance / 1000).toFixed(1)} km from search center`
    : trail.region;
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
  let loading = false;
  let locationPending = false;
  let resultsArea = "this map area";
  const locate = document.querySelector("#locate");

  function updateControls() {
    search.disabled = loading || locationPending || map.getZoom() < minimumZoom;
    locate.disabled = loading || locationPending;
  }

  function render() {
    const term = filter.value.trim().toLocaleLowerCase();
    const matches = trails.filter(trail => trail.name.toLocaleLowerCase().includes(term));
    lines.clearLayers();
    results.replaceChildren();

    for (const trail of matches) {
      L.polyline(trail.segments, { color: "#fff", weight: trail.isWay ? 6 : 10, opacity: 1, interactive: false }).addTo(lines);
      const route = L.polyline(trail.segments, {
        color: trail.isWay ? "#7a531d" : "#a93c08", weight: trail.isWay ? 3 : 6, opacity: 1
      }).addTo(lines);
      route.on("click", () => showTrail(trail));
      addTrailButton(trail, () => map.fitBounds(route.getBounds(), { padding: [36, 36], maxZoom: 16 }));
    }

    statusMessage.textContent = trails.length
      ? `${matches.length} of ${trails.length} mapped trails and paths shown · ${resultsArea}.`
      : `No mapped hiking routes or paths found · ${resultsArea}. Explore featured trails below.`;
    if (!trails.length) showFeatured(map);
  }

  map.on("zoomend", () => {
    updateControls();
    search.textContent = map.getZoom() < minimumZoom ? "Zoom in to search" : "Search this map area";
  });
  document.querySelectorAll("[data-location]").forEach(button => {
    button.addEventListener("click", () => map.setView(button.dataset.location.split(",").map(Number), minimumZoom));
  });
  locate.addEventListener("click", () => {
    locationPending = true;
    updateControls();
    statusMessage.textContent = "Waiting for your location…";
    map.locate({ timeout: 10000, maximumAge: 60000 });
  });
  map.on("locationfound", event => {
    locationPending = false;
    // Request a surrounding area using a rounded center instead of transmitting the exact location.
    const center = L.latLng(Number(event.latlng.lat.toFixed(2)), Number(event.latlng.lng.toFixed(2)));
    map.fitBounds(center.toBounds(nearbyRadius * 2), { maxZoom: 14 });
    const area = toSearchBounds(center.toBounds(nearbyRadius * 2));
    loadTrails(`(around:${nearbyRadius},${center.lat},${center.lng})`, area, "within about 5 km of your location", center);
  });
  map.on("locationerror", () => {
    locationPending = false;
    updateControls();
    statusMessage.textContent = "Location unavailable. Move the map to your area and select Search this map area.";
  });
  filter.addEventListener("input", render);
  search.addEventListener("click", () => {
    const area = toSearchBounds(map.getBounds());
    loadTrails(`(${area})`, area, "last searched map area", map.getCenter());
  });

  async function loadTrails(scope, geometryBounds, areaLabel, center) {
    if (loading) return;
    const query = `[out:json][timeout:10];(
      relation["type"="route"]["route"~"^(hiking|foot)$"]${scope};
      way["highway"~"^(path|footway|track)$"]["foot"!="no"]["foot"!="private"]
        ["access"!="no"]["access"!="private"]["footway"!~"^(sidewalk|crossing|traffic_island)$"]${scope};
    );out geom(${geometryBounds});`;
    loading = true;
    updateControls();
    filter.disabled = true;
    statusMessage.textContent = `Looking for trails · ${areaLabel}…`;

    try {
      const data = await fetchTrails(query);
      trails = data.elements.map(toTrail).filter(trail => trail.segments.length);
      for (const trail of trails) {
        trail.distance = Infinity;
        for (const segment of trail.segments) {
          for (const point of segment) trail.distance = Math.min(trail.distance, center.distanceTo(point));
        }
      }
      trails.sort((a, b) => a.distance - b.distance);
      resultsArea = areaLabel;
      filter.value = "";
      render();
    } catch {
      statusMessage.textContent = trails.length
        ? "The trail service is unavailable. Previous results are still shown."
        : "The trail service is unavailable. You can still explore the featured trails below.";
    } finally {
      loading = false;
      updateControls();
      filter.disabled = !trails.length;
    }
  }
  updateControls();
  statusMessage.textContent = "Featured trails. Search the visible map for more.";
  showFeatured(map);
}

function toSearchBounds(bounds) {
  return [
    Math.max(-90, bounds.getSouth()),
    L.Util.wrapNum(bounds.getWest(), [-180, 180], true),
    Math.min(90, bounds.getNorth()),
    L.Util.wrapNum(bounds.getEast(), [-180, 180], true)
  ].map(value => value.toFixed(5)).join(",");
}

async function fetchTrails(query) {
  for (const endpoint of trailEndpoints) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(endpoint + "?" + new URLSearchParams({ data: query }), { signal: controller.signal });
      if (!response.ok) continue;
      const data = await response.json();
      if (!data.remark && Array.isArray(data.elements)) return data;
    } catch {
      // A second provider can serve the same bounded request.
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new Error("No trail provider responded");
}

function toTrail(element) {
  const isWay = element.type === "way";
  const segments = [];
  for (const member of isWay ? [element] : element.members || []) {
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
    id: isWay ? `osm-way:${element.id}` : `osm:${element.id}`,
    name: element.tags?.name || element.tags?.ref || (isWay ? "Unnamed path" : "Unnamed route"),
    region: isWay ? "Mapped path segment" : element.tags?.route === "foot" ? "Mapped walking route" : "Mapped hiking route",
    isWay,
    description: element.tags?.description || [
      "This OpenStreetMap route preview shows the section in the searched area.",
      element.tags?.distance ? `Mapped distance: ${element.tags.distance}.` : "",
      element.tags?.operator ? `Route operator: ${element.tags.operator}.` : ""
    ].filter(Boolean).join(" "),
    url: `https://www.openstreetmap.org/${isWay ? "way" : "relation"}/${element.id}`,
    segments
  };
}
