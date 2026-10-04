# sv

Everything you need to build a Svelte project, powered by [`sv`](https://github.com/sveltejs/cli).

## Creating a project

If you're seeing this, you've probably already done this step. Congrats!

```sh
# create a new project
npx sv create my-app
```

To recreate this project with the same configuration:

```sh
# recreate this project
bun x sv@1.0.1 create --template minimal --types ts --install bun .
```

## Adding features

Add features to your project with `sv add`:

```sh
npx sv add
```

For example, to add Tailwind CSS:

```sh
npx sv add tailwindcss
```

## Developing

Once you've created a project and installed dependencies with `npm install` (or `pnpm install` or `yarn`), start a development server:

```sh
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

## Building

To create a production version of your app:

```sh
npm run build
```

You can preview the production build with `npm run preview`.

> To deploy your app, you may need to install an [adapter](https://svelte.dev/docs/kit/adapters) for your target environment.

## What it does

Despecialized is an unofficial, browser-based alternative to Specialized's dealer software
(Turbo Studio) for Turbo e-bikes with the MasterMind TCD-W 2 display. It's built on the idea that
you should be able to **service your own bike** — read its diagnostics, look after its battery and
fix its settings — without a dealer account or anyone's permission.

- **Overview** — bike, motor, display and battery at a glance
- **Unlock** — raise the assist cutoff via the wheel-circumference method, with your original
  value recorded and a clear warning that displayed speed will read low
- **Service**
  - *Diagnostics* — system status flags, stored event/error log (export, clear)
  - *Battery* — state of health, cycles, capacity, charge limit
  - *Ride settings* — assist support, peak power, acceleration, toggles (shuttle, beeper, stealth…),
    drive mode, with JSON backup/restore
  - *Motor* — calibration, live speed & torque test, counters, gear ratio
  - *Components* — radar, remote, junction box, Enviolo hub, torque sensor
  - *Maintenance* — service reminder, display clock & timezone
  - *Command console* and low-level motor writes, behind **Expert mode** in Settings
- **Data** — raw display/motor/drive tables and the activity log

See [`docs/FEATURE_INDEX.md`](docs/FEATURE_INDEX.md) for what's verified on hardware versus
implemented from the reverse-engineering docs.

## Compatibility

Despecialized talks to Specialized's **MasterMind TCD-W 2** display ("TCDW2") over USB-C using WebHID.

> **Tested on a 2026 Turbo Vado 2 5.0 only.** Everything else below is based on which bikes ship
> with a compatible display, not on testing — your mileage may vary on other models.

| Status | Display | Bikes |
|---|---|---|
| ✅ Tested | TCD-W 2 | 2026 Turbo Vado 2 5.0 |
| 🟢 Should work | TCD-W 2 (stem-mounted) | Turbo Vado Gen 2 / Vado 2 (2022–2026, incl. IGH & step-through), Turbo Como Gen 2 (2022+), Turbo Tero & Tero X (2022+), Turbo Porto (2025) |
| 🟡 Might work | TCU 2 (top-tube integrated) | Turbo Levo 3, Turbo Levo SL 2, Turbo Kenevo SL 2, Turbo Creo 2 |
| ❌ Not supported | Older displays | Original TCD-W (Gen 1), MasterMind TCD with fixed 2.2" LCD, original non-MasterMind TCU |

**About the TCU 2:** it's a close relative of the TCD-W 2 with the same USB-C port, so it may work, but
you might have to detach it from the top tube to reach the port. It may also report a different USB
ID, in which case it won't appear in the browser's device picker.

Sources: [TCD-W 2 fitment list](https://www.ciclisport.com/components/e-bike-parts/specialized-mastermind-wired-turbo-connect-display-tcd-w-2-with-full-color-tft-screen-for-gen2-vado-or-como-bike__39538),
[TCU 2 fitment list](https://www.bamcycles.com.au/specialized-mastermind-turbo-connect-display-unit.html),
[Porto TCD-W 2 stem mount](https://www.thebikefactory.co.uk/shop/components/sub/manufacturer-specific/specialized-stm-sub-porto-stem-mastermind-tcd-w-2-display-stem-mount-101916639/option/).

## Deploying to GitHub Pages

The app builds to a fully static site in `build/`, with an HTML file per route plus a `404.html`
fallback that GitHub Pages serves for any other path (the client-side router then takes over).

`.github/workflows/deploy.yml` builds and deploys on every push to `main`:

1. In the repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
2. Push to `main` (or run the workflow manually).

By default the site is built for `https://<user>.github.io/<repo>/`. If you're using a custom
domain or a `<user>.github.io` repository, add a repository variable `PAGES_BASE_PATH` set to `/`.

To build locally for a sub-path:

```sh
BASE_PATH=/my-repo bun run build
```
