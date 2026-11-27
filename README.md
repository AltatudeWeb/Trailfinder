# Trailfinder

Find a trail to hike with your friends.

Trail Atlas is a static web app for exploring mapped hiking and walking routes worldwide. Open `index.html` in a browser with internet access. Pick a starting area or move the map, then select **Search this map area**.

## GitHub Pages

Publish the repository root through **Settings → Pages**. For Trailfinder, the public address is https://altatudeweb.github.io/Trailfinder/.

## Enable sign-in and shared rankings

1. Create a Supabase project and run `competition.sql` once in its SQL Editor.
2. In **Authentication → URL Configuration**, set the site URL and add the exact GitHub Pages URL, including the trailing slash, to the allowed redirects. Enable email sign-in and configure a custom SMTP provider for public sign-ups.
3. Set `projectUrl` and `publishableKey` in `competition.js` using the project URL and public publishable key. Keep service-role and secret keys out of the repository.
4. Deploy, sign in with two email accounts, and confirm each account can set a display name and see both users on the leaderboard after logging a trail.

Each distinct trail ID earns 100 points. Completions are self-reported. The database prevents duplicate claims for the same account and trail ID. Guests can save device-local completions, which stay separate from the shared competition. Only display names and scores are exposed on the public leaderboard.

## Data coverage

The app queries OpenStreetMap's public Overpass API for hiking and walking routes, paths, footways, and tracks. **Near me** uses browser location permission and requests a search within about 5 km of a rounded location. Users can also search the visible map area. Route drawing can include ways that cross the search area's edges. Paths marked private and mapped sidewalks are excluded. Results reflect available mapping, and route segments do not earn competition points. Map tiles and trail results require internet access. The public API can rate-limit or time out, so a busy deployment needs its own trail-data service.

OpenStreetMap data is available under the [Open Database License](https://www.openstreetmap.org/copyright). App source can be stored on GitHub. The app reads trail records on demand from OpenStreetMap.
