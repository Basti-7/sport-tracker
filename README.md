# Sport Tracker

Basti & Maggie's yearly sport goals. A static page (GitHub Pages) that keeps its data in a private Google Sheet, reached through an Apps Script that asks for a passcode.

| File | Purpose |
|---|---|
| `index.html`, `style.css`, `app.js` | page, design and behaviour |
| `logic.js` | rules for years, calendar weeks, goals and paces |
| `triathlon.js`, `triathlon-view.js` | triathlon rules, and the section with its form |
| `apps-script/Code.gs` | the complete Google Apps Script behind the sheet |

## Set up or update the script

1. In the Google Sheet: **File > Make a copy**, as a backup.
2. **Extensions > Apps Script**: replace everything in the code file with `apps-script/Code.gs` and save.
3. Choose the function `einrichten` next to **Run** and run it. The execution log shows the passcode. Running it again shows the same one.
4. **Deploy > Manage deployments > Edit > Version: New version > Deploy.** Edit the existing deployment: a new one gets a different address, and the old address would stay open.
5. In **Manage deployments**, archive any other active web app deployment. Older versions do not ask for the passcode.

Publish the page together with the script. The two only work in matching versions.

## Security

- This repository and the page are public. Never put the passcode or personal results in here.
- The script checks the passcode on every request, for reading and writing. It is stored in **Project settings > Script properties > `PASSCODE`**.
- To change it, edit that property (at least 16 characters). Every device then asks for the new one.
- Anyone who can edit the sheet can also see the passcode, so share the sheet only with each other.

A triathlon is one row in the tab `Triathlon`. The page counts its disciplines as normal activities, so they appear in totals, goals and log without being stored twice.

Health entries (mobility, stretching, foot exercises) are rows in `Aktivitäten` with the sport `Health`. The page shows them in their own section with their own goal and leaves them out of every activity count.

## Tests

```bash
node --test tests/*.test.js
```
