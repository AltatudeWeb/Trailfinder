"use strict";

// Set these to the project's URL and publishable key when the database is provisioned.
const projectUrl = "";
const publishableKey = "";
const backend = projectUrl && publishableKey && window.supabase
  ? window.supabase.createClient(projectUrl, publishableKey) : null;
const pointsPerTrail = 100;
const storageKey = "trail-atlas-completions";
const get = id => document.getElementById(id);
const featuredTrails = [
  {
    id: "featured:chautauqua", name: "Chautauqua Trail", region: "Boulder, Colorado",
    center: [39.998, -105.282],
    description: "Start at Chautauqua Park and head uphill through open grassland toward Boulder’s Flatirons. The trail connects to the network of paths at the foot of the rock formations.",
    url: "https://bouldercolorado.gov/trail/chautauqua",
    image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/26/Chautauqua_park_with_flatirons.jpg/960px-Chautauqua_park_with_flatirons.jpg",
    credit: "Laura Scudder · CC BY-SA 3.0",
    creditUrl: "https://commons.wikimedia.org/wiki/File:Chautauqua_park_with_flatirons.jpg#Licensing"
  },
  {
    id: "featured:hooker-valley", name: "Hooker Valley Track", region: "Aoraki / Mount Cook, New Zealand",
    center: [-43.705, 170.1],
    description: "This valley walk starts near White Horse Hill and follows the Hooker River through tussock with views of the Southern Alps. Check the Department of Conservation page for current access and track conditions.",
    url: "https://www.doc.govt.nz/hooker-valley-track",
    image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/fe/NZ_Hooker_Valley_track.jpg/960px-NZ_Hooker_Valley_track.jpg",
    credit: "Jan Helebrant · Wikimedia Commons",
    creditUrl: "https://commons.wikimedia.org/wiki/File:NZ_Hooker_Valley_track.jpg#Licensing"
  }
];

let selectedTrail;
let user;
let completed = readLocalCompletions();

function readLocalCompletions() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    return new Set(Array.isArray(saved) ? saved : []);
  } catch {
    return new Set();
  }
}

function updateScore() {
  get("points").textContent = completed.size * pointsPerTrail;
  get("score-label").textContent = user ? "competition points" : "points on this device";
  if (!selectedTrail) return;
  get("complete").hidden = Boolean(selectedTrail.isWay);
  const logged = completed.has(selectedTrail.id);
  get("complete").disabled = logged;
  get("complete").textContent = logged ? "Trail logged · +100 pts" : "Log completed trail · +100 pts";
}

function showTrail(trail) {
  selectedTrail = trail;
  get("trail-title").textContent = trail.name;
  get("trail-region").textContent = trail.region;
  get("trail-description").textContent = trail.description;
  get("trail-source").href = trail.url;
  get("trail-status").textContent = trail.isWay ? "Points are available for complete routes." : "";
  const visual = get("trail-visual");
  visual.replaceChildren();
  if (trail.image) {
    const image = document.createElement("img");
    image.alt = `View along or near ${trail.name}`;
    image.src = trail.image;
    const credit = document.createElement("a");
    credit.href = trail.creditUrl;
    credit.textContent = trail.credit;
    visual.append(image, credit);
  } else {
    drawRoute(visual, trail.segments);
  }
  updateScore();
  get("trail-dialog").showModal();
}

function drawRoute(container, segments) {
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 320;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Illustration of the mapped route in the searched area");
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let south = 90, north = -90, west = 180, east = -180;
  for (const segment of segments) {
    for (const [lat, lon] of segment) {
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      west = Math.min(west, lon);
      east = Math.max(east, lon);
    }
  }
  const correction = Math.cos((north + south) * Math.PI / 360);
  const scale = Math.min(552 / Math.max((east - west) * correction, 0.00001), 232 / Math.max(north - south, 0.00001));
  ctx.fillStyle = "#dcead9";
  ctx.fillRect(0, 0, 640, 320);
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.strokeStyle = "#23523e";
  for (const segment of segments) {
    ctx.beginPath();
    segment.forEach(([lat, lon], index) => {
      const x = 320 + (lon - (east + west) / 2) * correction * scale;
      const y = 160 - (lat - (north + south) / 2) * scale;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  container.append(canvas);
}

get("complete").addEventListener("click", async () => {
  const trailId = selectedTrail.id;
  const activeUser = user;
  get("complete").disabled = true;
  try {
    if (activeUser) {
      const { error } = await backend.from("trail_completions").upsert(
        { user_id: activeUser.id, trail_id: trailId },
        { onConflict: "user_id,trail_id", ignoreDuplicates: true }
      );
      if (error) throw error;
    } else {
      completed = readLocalCompletions();
      localStorage.setItem(storageKey, JSON.stringify([...new Set([...completed, trailId])]));
    }
    if (activeUser !== user) return;
    completed.add(trailId);
    if (selectedTrail.id === trailId) {
      get("trail-status").textContent = activeUser ? "Completion saved to your account." : "Completion saved on this device.";
    }
  } catch {
    get("trail-status").textContent = "Couldn’t save this completion. Please try again.";
  } finally {
    updateScore();
  }
});

get("leaderboard-button").addEventListener("click", async () => {
  get("leaderboard-dialog").showModal();
  const list = get("leaderboard");
  const status = get("leaderboard-status");
  list.replaceChildren();
  if (!backend) {
    status.textContent = "The shared leaderboard is awaiting setup. You can log trails and earn points on this device.";
    return;
  }
  status.textContent = "Loading rankings…";
  const { data, error } = await backend.rpc("trail_leaderboard");
  status.textContent = error ? "Couldn’t load rankings." : data.length ? "" : "No ranked hikes yet. Add a display name and log a hike to join.";
  for (const row of data || []) {
    const item = document.createElement("li");
    item.textContent = `${row.display_name} · ${row.points} pts · ${row.trail_count} ${row.trail_count === 1 ? "trail" : "trails"}`;
    list.append(item);
  }
});

get("sign-in-button").addEventListener("click", () => get("auth-dialog").showModal());
if (!backend) {
  get("auth-status").textContent = "Email sign-in is awaiting setup. You can still log trails on this device.";
} else {
  backend.auth.onAuthStateChange((_event, session) => {
    user = session?.user;
    completed = user ? new Set() : readLocalCompletions();
    get("sign-in-button").textContent = user ? "My account" : "Sign in";
    get("auth-title").textContent = user ? "My account" : "Sign in";
    get("auth-form").hidden = Boolean(user);
    get("profile-form").hidden = !user;
    get("sign-out").hidden = !user;
    get("nickname").value = "";
    get("auth-status").textContent = "";
    updateScore();
    if (user) setTimeout(loadAccount, 0, user.id);
  });

  get("auth-form").addEventListener("submit", async event => {
    event.preventDefault();
    const button = event.submitter;
    button.disabled = true;
    const emailRedirectTo = new URL("./", location.href).href;
    const { error } = await backend.auth.signInWithOtp({ email: get("email").value, options: { emailRedirectTo } });
    get("auth-status").textContent = error ? "Couldn’t send a sign-in link. Try again shortly." : "Check your email for the sign-in link.";
    button.disabled = false;
  });

  get("profile-form").addEventListener("submit", async event => {
    event.preventDefault();
    const displayName = get("nickname").value.trim();
    if (!user || displayName.length < 2) {
      get("auth-status").textContent = "Enter at least two characters.";
      return;
    }
    const { error } = await backend.from("trail_profiles").upsert({ user_id: user.id, display_name: displayName });
    get("auth-status").textContent = error ? "Couldn’t save your display name." : "Display name saved.";
  });

  get("sign-out").addEventListener("click", async () => {
    const { error } = await backend.auth.signOut();
    if (error) get("auth-status").textContent = "Couldn’t sign out. Please try again.";
  });
}

async function loadAccount(userId) {
  const [hikes, profile] = await Promise.all([
    backend.rpc("my_trail_completions"),
    backend.from("trail_profiles").select("display_name").eq("user_id", userId).maybeSingle()
  ]);
  if (user?.id !== userId) return;
  if (!hikes.error) for (const row of hikes.data) completed.add(row.trail_id);
  if (profile.data) get("nickname").value = profile.data.display_name;
  if (hikes.error || profile.error) get("auth-status").textContent = "Some account data couldn’t load.";
  updateScore();
}

updateScore();
