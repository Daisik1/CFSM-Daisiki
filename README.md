# CF Server Monitor Tabler Theme

Vue 3 + Vite theme for CF-Server-Monitor. The dashboard and server detail view use the public monitoring API and WebSocket updates.

## Local development

```sh
npm ci
npm run dev
```

The development server uses its own origin as the API origin unless `API_BASE` is supplied at build time. A backend is required to display monitoring data.

## GitHub Pages

The workflow builds on pushes to `main` or `master` and on manual dispatch, then appends the build to the `dist` branch. In repository **Settings → Pages**, select `dist` as the deployment branch. Enable Actions write access for repository contents.

Configure repository Secrets as needed. `API_BASE` is a comma-separated list of Worker origins. `TITLE` and `BACKGROUND_IMAGE` provide build-time fallbacks. `CSP_API` and `CSP_STATIC` provide additional Content Security Policy sources for API connections and static assets. Values are embedded in the generated HTML and must not contain credentials. Site configuration returned by the Worker takes precedence where available.

For cross-origin deployments, set `CORS_ALLOWED_ORIGINS` on every Worker to the allowed frontend origins, separated by commas. Each value must be an origin without a path.

## Turnstile compatibility

The current upstream Worker issues the reusable `turnstile_verified` credential only from a `/api/config` request carrying the completed Turnstile token. The initial configuration request is needed to discover the site key, so this exchange requires a second configuration request. This theme maintains the requested single configuration request and displays an error when a new verification is required. A compatible Worker change that issues the credential on a permitted business response, or a change to the single-request requirement, is needed before first-time Turnstile access can work. Existing valid cached credentials can be reused.
