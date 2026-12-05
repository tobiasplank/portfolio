# Tobias Plank Portfolio

Personal portfolio website for Tobias Plank, built with Astro. The site combines a modern sans-serif interface with a pixel-inspired terminal hero animation and Pixelarticons.

## Technology

- [Astro 7](https://astro.build/)
- TypeScript in Astro frontmatter
- CSS custom properties for layout, colors, and themes
- [Pixelarticons](https://github.com/halfmage/pixelarticons)
- Departure Mono for pixel-style text and icons
- Plus Jakarta Sans for the primary interface typography

## Requirements

- Node.js `22.12.0` or newer
- pnpm
- Docker or Podman (for the local Supabase stack)

## Getting started

```sh
# 1. Install dependencies
pnpm install

# 2. Start the local Supabase stack (project_id "supabase_portfolio", ports 5433x,
#    so it runs next to other local stacks on 5432x)
pnpm dlx supabase start

# 3. Create the database schema from supabase/migrations/ and load supabase/seed.sql
pnpm dlx supabase db reset

# 4. Create your environment file and fill in the keys
cp .env.example .env
pnpm dlx supabase status   # shows the API URL and the keys

# 5. Start the dev server at http://localhost:4321
pnpm dev
```

The seed contains placeholder content and a dev invite for the recommendation form:
[http://localhost:4321/en/recommend/deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef](http://localhost:4321/en/recommend/deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef).
It can be used once; `pnpm dlx supabase db reset` restores it. Supabase Studio runs at
[http://localhost:54333](http://localhost:54333).

## Commands

Run commands from the project root:

| Command                           | Description                                            |
|-----------------------------------|--------------------------------------------------------|
| `pnpm install`                    | Install dependencies.                                  |
| `pnpm dev`                        | Start the Astro development server in background mode. |
| `pnpm build`                      | Build the production site in `dist/`.                  |
| `pnpm preview`                    | Preview the production build locally.                  |
| `pnpm dlx supabase start`         | Start the local Supabase stack.                        |
| `pnpm dlx supabase stop`          | Stop the local Supabase stack.                         |
| `pnpm dlx supabase db reset`      | Recreate the local database from migrations and seed.  |
| `pnpm dlx supabase migration new` | Create a new migration file.                           |

## Backend (Supabase)

All content (profile, experience, contact) and recommendations live in Supabase. The website only uses the
anon key on the server; row level security allows reading public content and approved recommendations only.
Schema, policies and retention jobs are in `supabase/migrations/`.

### Production

Production runs on the self-hosted, trimmed Supabase stack in the `portfolio-db` container (see the infra
repository). The `ASTRO_ENV` secret sets:

```sh
SUPABASE_URL=http://portfolio-db.incus:8000
SUPABASE_ANON_KEY=<PORTFOLIO_DB_ANON_KEY from the infra repository>
```

Every deploy runs `scripts/db-migrate.sh production` before the new release goes live. It pipes pending
migrations into Postgres via `incus exec` (no database port or password in CI) and records them in
`supabase_migrations.schema_migrations`. Migrations must stay compatible with the release that is still running.

### Recommendations

The form at `/<locale>/recommend/<token>` is not linked anywhere and is excluded from search engines. Each link
works once.

- **Create a link** (locally: Studio SQL editor; production: `psql` in `portfolio-db`):
  `select * from private.create_recommendation_invite('Jane Doe', interval '30 days');`
  → `https://<domain>/en/recommend/<token>` (the token is shown only once; only its hash is stored)
- **Approve**: set `status` to `approved` in `recommendations`. Only approved entries appear on the About page.
- **Reject**: delete the row (the privacy policy promises immediate deletion).
- **Revoke a link**: set `revoked_at` in `recommendation_invites`.
- **Retention**: a daily pg_cron job deletes rejected and unreviewed (90 days) recommendations and stale
  invites (`private.purge_recommendation_data()`).

## Project structure

```text
public/                 Static assets and local fonts
src/
├── components/         Reusable Astro components
├── data/               Shared site data
├── layouts/            Page shell, navigation, footer, and document head
├── pages/              Website routes
└── styles/             Global, layout, and component styles
```

## Routes

- `/` — Home
- `/about` — About
- `/projects` — Projects
- `/blog` — Blog
- `/imprint` — Imprint
- `/privacy_policy` — Privacy policy

## Theme behavior

Theme initialization happens in the document head to avoid a flash of the wrong theme:

1. A manually selected theme from `localStorage` takes priority.
2. On a first visit, the browser's `prefers-color-scheme` preference is used.
3. Dark mode is used as the fallback.

The `ToggleTheme` component owns the button and persistence logic. The Hero component observes changes to `data-theme` and updates the active label color and icon automatically.

## Navigation controls

The navigation contains two reusable UI components:

- `src/components/ui/ToggleTheme.astro` switches between light and dark mode and stores the selected theme in `localStorage`.
- `src/components/ui/ContactMe.astro` renders the hover- and focus-based contact menu.

The Contact Me links are configured in the `contactLinks` array inside the component. Each entry contains:

```yaml
{
    label: "GitHub",
    href: "https://github.com/tobiasplank",
    icon: githubIcon,
    darkColor: "rgb(251 251 248)",
    lightColor: "rgb(36 36 36)",
    external: true,
}
```

`darkColor` and `lightColor` define the icon color for each theme. Set `external` to `true` for web links that should open in a new tab. External links receive `target="_blank"` and `rel="noopener noreferrer"`; email links should use `external: false` and a `mailto:` URL.

The component styles are kept separately in `src/styles/ui/contact_me.css` and `src/styles/ui/toggle_theme.css`. The Contact Me menu opens when the component is hovered or focused, while individual links use the CSS `:has()` selector to move the inverted visual treatment from the trigger to the active menu item.

## Hero animation

Animated labels are configured in `src/components/Hero.astro`. Each sequence contains its text, icon, accessible label, and separate light/dark colors:

```yaml
{
    text: "automation ",
    icon: "file-big-code",
    label: "code",
    color: {
        dark: "rgb(80 220 150)",
        light: "rgb(20 130 80)",
    },
}
```

The animation uses `IntersectionObserver` and an `AbortController`. It runs only while the Hero is visible and cancels its timers when the component leaves the viewport. Users who prefer reduced motion see the first sequence without animation.

## License

The source code is licensed under the [MIT License](LICENSE).

Personal content, images, branding, and portfolio materials remain © Tobias Plank and may not be reused without permission.
