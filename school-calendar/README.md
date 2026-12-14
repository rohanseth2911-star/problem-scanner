# SchoolCal: school calendar & planner

A school calendar and planner that runs entirely in your browser. It combines a class manager and a tasks list with the core features of Google Calendar. It's plain HTML, CSS and JavaScript (ES modules), with no frameworks, build step or runtime dependencies. Your data stays in your browser's `localStorage`.

## Features

### School
- **Class manager** (sidebar → *My classes*, or the pencil icon): name, teacher, room, colour, days, times, term start/end and calendar. Each class fills in every matching day of the term automatically.
  - Editing a class's days, times or term changes it **from today onward**. Past sessions stay as they were.
  - Deleting a class sends it, and its generated sessions, to Trash. Events that are only *linked* to the class, such as an exam, are kept.
- **Tasks panel** (right side, similar to Google Tasks): grouped into Overdue / Today / Upcoming / No date / Completed. Tasks can be linked to a class (shown as a colour chip), sorted by due date or priority, and completed with a checkbox (strike-through animation). The add box understands dates: “Lab report due Friday”.
- **Time-blocking**: drag a task by its ⋮⋮ handle onto the Day or Week grid, or press its calendar button (“Schedule”). This creates a dashed time block linked to the task.
- **Exams**: mark any event or task as an exam (titles containing *exam / quiz / test / midterm* are flagged automatically). Exams get a red **EXAM** badge, and Agenda view shows an “Upcoming exams” strip with countdowns.

### Calendar
- **Day, Week, Month, Year and Agenda** views, animated when you switch. Also: a Today button, previous/next arrows, and a label for the current period.
- **Mini calendar** with dots on busy days. Click a date to jump there.
- **Current-time line** in Day and Week views. On load, the grid scrolls to about an hour before now.
- **Overlapping events** are laid out side by side, as Google Calendar does.
- **Mouse and touch** (pointer events):
  - Click an empty slot to quick-create, or drag to create with that time range (snaps to 15 minutes).
  - Drag events to move them (across days too). Drag the bottom edge to resize.
  - Drag chips between days in Month view.
  - On touch screens, long-press (≈⅓ s) to start a drag, so ordinary swipes still scroll.
- **Recurring events**: daily / weekly on chosen days / monthly / yearly, with a custom interval and an end date or occurrence count. When you move, edit or delete one occurrence, you choose **This event / This and following / All events**.
- **Event details** popover with Edit, Duplicate and Delete.
- **Calendars list**: show/hide, recolour, rename, delete (to Trash), and “+ New calendar”.
- **Focus time** events get a striped style.

### Productivity
- **Quick-add bar** that understands plain English, shows a live preview of what it parsed, and opens the full editor when it isn't sure. Examples:
  - `Math study group Friday 4pm to 5:30pm`
  - `Bio exam next Tuesday 9am`
  - `Gym every Mon Wed Fri 7-8am`
  - `Essay due Dec 20` (creates a task)
  - `Lunch with Sam tomorrow at noon for 1 hour`
  - `Chess club 3:30pm` (no date means today, or tomorrow if the time has passed)
  - Also: `daily`, `every weekday`, `every other Tue`, `until Mar 1`, `in 3 days`, `12/18`, `2026-12-18`, `tonight at 7`.
- **Search** across events, classes and tasks: title, teacher, room, location, description and calendar name. Matches are highlighted, and clicking a result jumps to it.
- **Reminders** with the browser Notification API. Permission is requested only when you turn reminders on. An in-app alert is always shown as well. **Reminders only fire while the page is open.**
- **Undo** after every delete, move, resize and edit.
- **Trash** for deleted events, tasks, classes and calendars, with Restore and Delete forever. Items are purged automatically after 30 days.
- **Import / export**:
  - `.json`: full backup of everything, and restore with **Merge** or **Replace**.
  - `.ics`: RFC 5545 export (RRULE, EXDATE, RECURRENCE-ID overrides, VALARM, all-day `VALUE=DATE`, CRLF, folded lines, escaped text). It imports into Google Calendar, and `.ics` files exported from Google Calendar can be imported.

### Design
- Light theme (white with soft-peach `#FFDAB9` and warm-peach `#FF9E7D` accents) and dark theme (`#121212` / `#1E1E24`). The first visit follows your system setting; after that, your choice is remembered.
- Responsive from 360 px phones to 2560 px desktops. On small screens, the sidebar and tasks panel become drawers.
- Accessibility: semantic landmarks, labelled icon buttons, visible focus rings, focus-trapped dialogs, and badges and icons alongside colour (colour is never the only signal). Respects `prefers-reduced-motion`.

## Keyboard shortcuts

Shortcuts are ignored while you type in a text field.

| Key | Action |
| --- | --- |
| `C` | Create event |
| `T` | Go to today |
| `D` / `W` / `M` / `Y` / `A` | Day / Week / Month / Year / Agenda view |
| `N` or `J` | Next period |
| `P` or `K` | Previous period |
| `/` | Focus search |
| `Delete` / `Backspace` | Delete the selected event |
| `Esc` | Close dialog, popover or drawer |
| `?` | Show shortcuts help |

## Files

```
index.html            app shell
.nojekyll             tells GitHub Pages to serve files as-is
css/style.css         theme tokens, layout, components, animations
js/app.js             bootstrapping, state, hash routing (#/week/2026-12-14)
js/store.js           localStorage persistence, schema versioning, migrations, all data changes
js/recurrence.js      date helpers + recurrence expansion
js/views.js           Day / Week / Month / Year / Agenda (+ Trash, Search) renderers
js/dnd.js             drag to create / move / resize, task time-blocking
js/nlp.js             quick-add natural-language parser
js/ics.js             iCalendar import / export
js/notifications.js   reminders
js/ui.js              modals, popovers, editors, sidebar, tasks panel, toasts, shortcuts
```

Data is stored under the `localStorage` key `schoolcal:v1` with a `schemaVersion`. When the data format changes, `migrate()` in `js/store.js` upgrades old data step by step instead of wiping it.

## Run it locally

Any static web server works. ES modules don't load from `file://`, so don't just double-click `index.html`.

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000/>.

## Deploy to GitHub Pages (step by step)

### 1. Create a repository
1. Sign in at [github.com](https://github.com) and click **+ → New repository**.
2. Give it a name, for example `school-calendar`.
3. Choose **Public**. (Pages on private repositories needs a paid plan.)
4. Click **Create repository**.

### 2. Upload the files

**Option A: web uploader (no tools needed)**
1. On the new repository page, click **Add file → Upload files**. (On an empty repo, click the “uploading an existing file” link.)
2. Open the folder that contains `index.html` on your computer. Select **everything inside it**, including the `css` and `js` folders and `.nojekyll`, and drag it all into the browser window. Dragging folders keeps the folder structure.
   - `.nojekyll` is a hidden file. On macOS, press `Cmd + Shift + .` in Finder to show hidden files. On Windows, tick *View → Hidden items*. If it won't upload, create it on GitHub instead: **Add file → Create new file**, name it `.nojekyll`, leave it empty, and commit.
3. Check that `index.html` is at the **top level** of the repo, not inside another folder.
4. Click **Commit changes**.

**Option B: git command line**

Run these one at a time from inside the folder that contains `index.html` (replace `<user>` and `<repo>`):

```bash
git init
```

```bash
git add .
```

```bash
git commit -m "SchoolCal"
```

```bash
git branch -M main
```

```bash
git remote add origin https://github.com/<user>/<repo>.git
```

```bash
git push -u origin main
```

### 3. Turn on Pages
1. In the repository, go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **Deploy from a branch**.
3. Pick branch **`main`** and folder **`/ (root)`**, then click **Save**.

### 4. Open your site
Wait 1–2 minutes (the **Actions** tab shows the deployment running), then open:

```
https://<user>.github.io/<repo>/
```

### 5. Troubleshooting
- **Blank page:** open the browser console (F12 → *Console*).
  - A `404` for `style.css` or `app.js` usually means a file is missing or in the wrong folder.
  - Paths on GitHub Pages are **case-sensitive**: `JS/App.js` is not `js/app.js`. Folder and file names must be exactly as listed above.
  - All paths in this app are relative (`./css/…`, `./js/…`), so it works from any sub-path.
- **404 “There isn't a GitHub Pages site here”:** Pages is serving the wrong branch or folder, or `index.html` isn't at the root of that branch. Re-check **Settings → Pages**, and make sure you didn't upload the files inside an extra folder.
- **Old version still showing:** do a hard refresh (`Ctrl + Shift + R`, or `Cmd + Shift + R` on Mac), or wait a few minutes for the GitHub CDN cache to clear.
- **Reminders don't appear:** your browser may be blocking notifications for the site. You'll still see in-app alerts, but only while the page is open.

## Known limitations
- Reminders can't fire when the page is closed. That would need a push server, which a static site doesn't have.
- `.ics` export uses floating local times plus `X-WR-TIMEZONE`, which Google Calendar reads correctly. Imported repeat rules this app can't represent are simplified, and you'll see a warning. Examples are “2nd Tuesday of the month” and `RDATE`.
- Data lives in one browser. Use **Import & export → Export backup** to move it to another device.
