# play-web: play.frakma.io landing page (warble-gcp-v3.0#28)

A static page rendered from `services.json`. It replaces the frakma.io homepage build that play.frakma.io serves today.
- `npm test`: checks canonical/og:url, that there are no self-links, and that the statuses are valid.
- `npm run build` writes `dist/index.html`. With `ROUTES_LIVE=1`, `running` services link to their single-level host (`reflexion-play.frakma.io`, `phoenix-play.frakma.io`; warble-gcp-v3.0#45). Only set it, or flip status to `live`, once the Access-protected hosts are rolled out;
  set it only after the HTTPRoutes and DNS from warble-gcp-v3.0 are live.
- The image serves on :80 with `/healthz`, which matches the live Deployment (containerPort 80, probe /healthz). Check the
  Deployment's containerPort before rollout.

The statuses come from a hand check of the cluster. Update `services.json` when a service changes state.
