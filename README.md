# Quiz App — Frontend (`main`)

This branch contains the React/Vite quiz interface. The Express question-bank
API is kept separately on the `server` branch.

## Run

```sh
npm install
npm run dev
```

The frontend runs on port `5000`. To create a production build, use
`npm run build`; use `npm run preview` to preview that build.

The Vite development and preview servers proxy /api to https://vidyaneer.onvoroa.com. Replit starts only the frontend; the backend remains on the server branch and is deployed separately.

For static-only hosting, configure a same-origin /api reverse proxy to the same backend. The Vite proxy requires a running Vite server. Verify the remote /api/health endpoint before deployment.
