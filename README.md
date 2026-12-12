# TaskMan

TaskMan is one server with a separate account for each person. The website, the desktop window, a phone browser, and the browser extension all talk to that server. Each account has its own projects, sections, labels, filters, and tasks.

## Requirements

- Node.js 20 or newer
- npm
- Docker, when you want the home server

## Develop on this computer

```bash
npm install
npm run dev
```

That starts three processes: the API on port 8787, the website on port 5173, and the Electron window. The website calls `/api`, and Vite proxies that to the local API. Create an account on the first screen. There is no shared passphrase.

Press Ctrl+K to open quick add and Ctrl+F to search.

Quick add reads the title. `Pay rent tomorrow p1 every month #Home @bills at 9am` sets the date, priority, repeat, project, label, and time.

Saved filters match every word you type: `today`, `overdue`, `tomorrow`, `upcoming`, `next week`, `no date`, `recurring`, `completed`, `p1`, `@label`, `#project`, or text from the task name. Quote a project name that contains spaces, as in `#"Home Reno"`.

If Electron reports that it failed to install, download the runtime and start again:

```bash
node node_modules/electron/install.js
npm run dev
```

## Home server

Set a long random `TASKMAN_JWT_SECRET` before the first start, then open the site from any device on the network. People sign in with their own email and password.

```bash
set TASKMAN_JWT_SECRET=replace-with-a-long-random-string
docker compose up -d --build
```

The site and the API are the same process. Accounts and tasks are stored in the `taskman-data` volume at `/data/taskman.json`. A previous shared list at `/data/document.json` is copied into the first account created on that server. A phone can use Add to Home Screen. The sidebar collapses behind a menu button on a narrow screen.

The browser uses `/api` on the same origin. Set `VITE_API_URL` at build time when the API lives on another origin.

## Browser extension

```bash
npm run build:extension
```

In Chrome or Edge, open `chrome://extensions`, turn on Developer mode, and load `extension/dist`. The toolbar button opens the same TaskMan app as the website in a popup under the icon. It signs in to `https://taskman.aamoghtech.org/api`. Set `VITE_API_URL` before building when the extension should use another API.

## Saved tasks on this device

After sign-in, tasks are kept in this browser under `tasks_cache_<user id>`. The list appears from that copy immediately, then refreshes from the server. Log out clears the signed-in account's copy and the tasks on screen. Another account on the same browser uses a different key.

An empty account can still import an older browser copy from `local-tasks-document`, or the desktop file `%APPDATA%\local-tasks\data.json`.

## Desktop app

```bash
npm run build:desktop
```

That writes Windows programs into `release/`:

- `TaskMan-Setup-<version>.exe` is the installer. A friend runs it, and TaskMan appears on the desktop and in the Start menu. Node.js is not required.
- `TaskMan.exe` is a single portable program. Copy it anywhere and open it.
- `latest.yml` and `TaskMan-Setup-<version>.exe.blockmap` are the update files. Installed copies read `latest.yml` to see if a newer version exists.

The installed app keeps accounts and tasks for that Windows user in `%APPDATA%\TaskMan` until Online account is turned on. The window starts its own local server on `127.0.0.1`, so nothing else has to be running.

Closing the window leaves TaskMan running in the system tray. Click the tray icon to open it again. Right-click that icon and choose Quit to stop it. Closing the window does not install an update.

### Send an update

Raise `version` in `package.json`, then run `npm run build:desktop`. Copy these files from `release/` into the folder served at `https://taskman.aamoghtech.org/updates`:

- `latest.yml`
- `TaskMan-Setup-<version>.exe`
- `TaskMan-Setup-<version>.exe.blockmap`

`latest.yml` has to be available at `https://taskman.aamoghtech.org/updates/latest.yml`. That file is what the installed apps read.

An installed copy checks that address when it opens, and again every four hours. A bar names the new version and offers **Install now** and **Later**. Install now downloads the installer and runs it. Later hides the bar until the next time that person opens TaskMan. The portable `TaskMan.exe` does not update itself. Friends who installed a build from before this check have to run one new installer by hand. After that, they get the bar.

Windows may show SmartScreen when the installer runs, because the app is not signed.

### Online account

The sign-in screen and Settings → General have an **Online account** switch. It is only in the desktop app. Off keeps using the account on this computer. On signs in to the server address, which starts as `https://taskman.aamoghtech.org`. Each server keeps its own sign-in. Tasks already stored on the computer stay in `%APPDATA%\TaskMan\taskman.json` when the switch changes. The choice is saved in `%APPDATA%\TaskMan\connection.json`.

`npm start` still opens the Electron window against the Vite dev server on port 5173. Use `npm run dev` while changing the app.
