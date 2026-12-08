# DBB Taproom Checklist: setup

The app is a small website that installs on the Galaxy tablet like an app. You need to do three things once: put it online, give it a Dropbox key, and install it on the tablet.

## 1. Put the app online (GitHub Pages, free)

1. Unzip `taproom-app.zip` on a computer. You get a folder named `taproom-app`.
2. On GitHub, click **New repository**. Name it `dbb-taproom` and make it **Public**: GitHub Pages is free only for public repositories unless you're on a paid plan. Tick **Add a README file**, then click **Create repository**.
   - Being public is OK. The code holds no passwords or keys. The Dropbox key, staff names, and checklist data stay on the tablet and in your Dropbox, never in the repository.
3. In the new repository, click **Add file > Upload files**. Open the `taproom-app` folder and drag **everything inside it** (`index.html`, `css`, `js`, `icons`, `manifest.webmanifest`, `sw.js`, `SETUP.md`) onto the page. Don't drag the folder itself. Click **Commit changes**.
4. Go to **Settings > Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, set the branch to **main** and the folder to **/ (root)**, then click **Save**.
5. After a minute or two the page shows the address: `https://deesbrosbrew-droid.github.io/dbb-taproom/`. You need it, ending with the `/`, in step 2.

**Already done:** the `dbb-taproom` repository is set up and the app is live at that address. Claude can push future updates directly.

To update the app later, upload the changed files the same way. The tablet picks up the new version the next time the app opens while online.

(Netlify works too: drag the folder onto https://app.netlify.com/drop. Use whichever you prefer.)

## 2. Create a Dropbox app key

This lets the app save reports into your Dropbox without storing a password on the tablet.

1. Sign in to Dropbox in a browser with an account that can open `/03 TAPROOM`. Then go to https://www.dropbox.com/developers/apps and click **Create app**.
2. Choose **Scoped access**, then **Full Dropbox**. The app needs to reach `/03 TAPROOM/Nightly Reports`.
3. Name it `DBB Taproom Operations and Checklist`, then click **Create app**.
4. On the **Permissions** tab, tick `files.content.write` and `files.content.read`, then click **Submit** at the bottom.
5. On the **Settings** tab:
   - Under **OAuth 2 > Redirect URIs**, add `https://deesbrosbrew-droid.github.io/dbb-taproom/` (with the slash at the end) and click **Add**.
   - Copy the **App key**. Do not copy the App secret; the app doesn't need it.

## 3. Set up the tablet

1. On the Galaxy tablet, open Chrome and go to `https://deesbrosbrew-droid.github.io/dbb-taproom/`.
2. Tap the **⋮** menu, then **Add to home screen > Install**. The app now opens from its own icon, full screen.
3. In the app, tap the gear icon and enter the PIN. It starts as **1234**.
4. **Settings:** paste the Dropbox app key, then tap **Connect Dropbox** and sign in with the account from step 2. Change the admin PIN.
5. **Staff:** add each bartender and manager. Tick **Manager / lead** for anyone who closes as a manager, and enter certification expiration dates.
6. **Vendors:** fill in contacts, order days, and delivery days.
7. **Stock:** fill in the missing re-order points.
8. **Settings > Back up settings to Dropbox.** This saves the setup to `/03 TAPROOM/Nightly Reports/_app data/settings.json`. A second tablet can load it later with **Restore settings from Dropbox**.

## Where reports go

Each night **Close & Save Report** saves:

- `/03 TAPROOM/Nightly Reports/2026/12-December/2026-12-07 Taproom Report.pdf`
- `/03 TAPROOM/Nightly Reports/2026/12-December/2026-12-07 Taproom Report.xlsx`
- the raw data in `_app data/days/`, for the cash drawer screens and multi-tablet sync later

If the Wi-Fi is down at close, the checklist still closes. The app shows a **Retry** button at the top and uploads automatically when the tablet is back online. The last 30 nights can be downloaded again from **Admin > History**.

## Good to know

- The checklist data lives on the tablet until it's closed. Clearing Chrome's site data for the app erases the current night and the settings, so back up settings after making changes.
- A new checklist starts automatically at 4:00 AM. A close after midnight still counts as the previous night. You can change the hour in Settings.
- The PIN keeps staff out of the admin screen. It is not strong security, so don't reuse a password.
