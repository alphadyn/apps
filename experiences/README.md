# Experiences

**Live app:** [Open Experiences](https://alphadyn.github.io/apps/experiences/)

> Part of [Alphadyn Apps](../README.md) · [Browse the catalog](../index.html)

> Map-based journal and share-preview app. See the [repository catalog](../README.md) for shared setup and deployment context.

A browser-based app for recording trips, Experiences, and named Events with maps, locations, and media. The logged-out home page introduces the app through a welcome screen; sign-in is required before creating or exploring private content.

Select the Experiences logo in the header to reload the app's entry page. The app then shows its welcome screen or signed-in workspace according to the current session.

## Features
- **Check in** by typing a known place name (city, address, landmark); it's geocoded into coordinates
  and dropped as a pin on an interactive map — no browser location permission required
- **Map display** built with [Leaflet](https://leafletjs.com/) and [CARTO](https://carto.com/basemaps) basemap tiles (built from OpenStreetMap data)
- **Check-ins** are listed with place name or photo filename, coordinates, and timestamp, and
  persisted permanently in Supabase so they are available across browsers and page refreshes
- **Multi-user accounts**: sign up and sign in with a unique username; each user has private trips and check-ins
- **Welcome and access control**: anyone can view the home-page welcome screen, while continuing into trips or Experiences requires signing in or creating an account
- **Trips**: create, reorder, and switch between multiple groups of check-ins; the first trip is the default shown at login
- **Experiences and events**: build private or public Experience collections, then add named Events with a date/time, location, description, and photo, video, or audio attachments
- **Event maps**: open an Experience to see all Event pins on a dedicated map, select an Event card to focus its pin, and reset the map to show every Event
- **Location picking**: find a city, region, or country by name, or choose a precise Event location by clicking the Event creation or editing map
- **Experience links**: every Experience has a stable copyable URL; enable its Public toggle to open a standalone shared Experience page where visitors can view its map and add or edit named Events with a location, date/time, description, and attachments. Public share links show an Experience-specific mobile preview with its title, description, event count, and first public image
- **Message preview artwork**: links use a simple square map illustration with tourist photos visibly connected to their pins, plus a concise app description. The PNG artwork is supported by common message-preview crawlers. Open [share-preview.html](share-preview.html) to see the mobile Messages card mockup
- **Public trip links**: copy a URL to share a read-only trip with anyone; visitors to the home page see the featured public trip by default
- **Admin area**: administrators can edit user profiles, trip names, and any check-in, or delete trips and check-ins
- **Map pinning**: right-click any point on the map and choose **Drop pin** to save that coordinate as a check-in
- **Media attachments**: attach up to five local image, video, or audio files to each check-in
- **Photo upload**: choose a JPEG photo with embedded GPS EXIF data and the app reads the coordinates
  and plots a separate marker for where the photo was taken
- Clear status messages if a typed location can't be found or a photo has no embedded GPS data

## Run it
This app loads Leaflet, CARTO basemap tiles and the EXIF library from CDNs.
For authenticated use, follow the [shared account setup](../auth/README.md) and
open `/apps/experiences/` on GitHub Pages. The existing landing
session is accepted automatically; signup/login use the same shared usernames.
Name/photo edits synchronize across apps; status and URL remain app-specific.
A static-only visual preview can be served from the repository root:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000/experiences/ in your browser. The static server
does not provide `/api/auth` and will report sign-in unavailable.

## Deploy mobile share previews
Public Experience share links use generated GitHub Pages URLs at `/experiences/share/<experience-id>/`. The Pages build creates one HTML page per public Experience with its title, description, and first available photo, then forwards visitors to the app's `?experience=<id>` view. GitHub Pages serves the same HTML for every query-string URL, so share the generated `/share/<id>/` link for an experience-specific preview. Generated pages refresh on each successful Pages build; the workflow also runs every five minutes. A new share link can take up to five minutes to publish, and messaging apps may cache older preview metadata. Previously distributed Vercel preview links continue to work.

The Pages build reads the central public Supabase URL/key from [../auth/client.js](../auth/client.js). Public experience, location, and media row-level security policies ensure private content is not included. To build locally, run `python3 experiences/build_share_pages.py` from the repository root.

## How to use
1. Open the app to view the welcome screen. Choose **Log in** or **Sign up** before starting a trip or exploring Experiences, then choose an existing trip or create a new one. Type a known location (e.g. "Paris, France" or "350 Fifth Avenue, New York") into the check-in box
   and click **Check In**. A marker appears on the map and the check-in is added to the top of the
  "Check-Ins" list.
2. Right-click any point on the map and choose **Drop pin** to add a coordinate check-in. Open its
  Edit screen to add image, video, or audio files to the location.
3. Click **Choose a photo** and pick a JPEG photo taken with a phone or camera that recorded GPS data.
  If the photo has location data, a marker appears on the map and the photo is added to both the
  "Check-Ins" history and the photo list below.
4. Open **Experiences** in the header and create an Experience. Open it to view its Event map, then use **+** to add an Event with a name, location, time, description, and attachments. Use **Edit** on an Event to revise its details, media, or map location.

## Main files
- `index.html` — page structure (map, check-in form, check-in list, photo upload)
- `app.js` — Leaflet map setup, location search/check-in logic, EXIF GPS extraction, and rendering
- `styles.css` — layout and visual styling

## Notes
- Check-in locations are stored in Supabase, and media files are stored in the configured Supabase Storage bucket.
- Run [supabase-schema.sql](supabase-schema.sql) in the Supabase SQL editor before using the app.
- Re-run that schema after app updates, then reapply the shared auth migrations; it uses idempotent migrations for fields such as `avatar_url`.
- Existing deployments can add Experiences and Events without resetting data by running [experiences-migration.sql](experiences-migration.sql) in the Supabase SQL editor, then refreshing the app. Re-run it after Experience updates to apply idempotent fields and policies such as `event_name`, collection ordering, public Event creation, and attachment permissions.
- The public project settings in [supabase-config.js](supabase-config.js) come from the shared account client.
- Follow the shared account provider/signup settings. Promote the first administrator by changing their
  profile `role` to `admin` in `checkin_map_profiles`.
- Shared username login can use an email address, but does not verify it. Email usernames are public. Existing app-specific aliases require the explicit migration in the shared guide.
- The schema includes a backfill for users that existed before the profile trigger was installed.
- Location search (turning a typed place name into coordinates) uses the free
  [Nominatim](https://nominatim.org/) API.
- Photo EXIF data is read in the browser; the selected photo is uploaded to Supabase Storage when it is mapped.

## Test the project
Run the repository-wide test suite from the project root:

```bash
./run_tests.sh
```

## Generate the report
Run the generator script to create a simple HTML artifact for this project:

```bash
python3 generate_report.py
```

This writes [generated_report.html](generated_report.html) in the same folder.
