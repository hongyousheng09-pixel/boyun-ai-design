# Repository Guidelines

## Project Structure

The design workbench uses React and TypeScript in `src/`. Put screen-level components in `src/components/` and specialized studio panels in `src/components/studio/`. Shared API calls belong in `src/api.ts`, shared types in `src/types.ts`, and workflow and export helpers in `src/utils/`.

The Express backend starts in `server/index.mjs`. SQLite persistence lives in `server/db.mjs` and AI provider integrations in `server/aiProviders.mjs`. Put imported frontend assets in `src/assets/` and directly served demo images and provider logos in `public/assets/`.

## Local Development

Use Node.js 24, the version verified in `DEPLOYMENT.md`. Run commands from the repository root.

- `npm ci` installs dependencies from the lockfile.
- `npm run server` starts the API on port 3001. Run `npm run dev` in a second terminal and open the URL Vite prints. Vite proxies `/api` and `/uploads` to Express.
- `npm run lint` checks the code with Oxlint, including React Hooks rules.
- `npm run build` type-checks TypeScript and bundles the frontend into `dist/`. To exercise the production setup, stop the development API process and run `npm start` to serve the bundle and API together.

## Coding Style

Use two-space indentation and match the surrounding file’s punctuation. Use PascalCase for React components and their filenames, such as `WorkbenchModelSwitcher.tsx`. Use camelCase for functions and utility modules, such as `zipBuilder.ts`. Keep backend modules in ES module format with the `.mjs` extension.

## Testing

The repository has no automated test script or coverage threshold. Run lint and build, then exercise the changed workflow. For example, after changing model routing, switch workbench steps and verify the selected model for each step. For backend changes, check that `GET /api/health` returns `ok: true`, then exercise the affected endpoint.

## Commits and Pull Requests

Recent commits use a lowercase prefix such as `feat:`, `fix:`, `style:`, or `assets:` followed by a concise Chinese summary. In a pull request, describe the affected workflow, link any related issue, and list the checks performed. Include a screenshot for visible changes. Keep credentials, SQLite files, and user uploads out of commits.
