# Get the data in your Google Drive (one time, about 5 minutes)

At the end of the study, the app sends the 5 files to **your Google Drive**.
You do not need a server. It is free.

## Steps

1. Go to **https://script.google.com** and sign in with your Google account.
2. Click **New project** (top left).
3. Delete all the text in the editor.
4. Open `google-drive/Code.gs` (in this repo). Copy **all** of it. Paste it into the editor.
5. Click the **Save** icon (floppy disk).
6. Click the blue **Deploy** button (top right) → **New deployment**.
7. Click the gear icon next to "Select type" → choose **Web app**.
8. Set:
   - **Execute as:** Me
   - **Who has access:** Anyone
9. Click **Deploy**.
10. Google asks for permission. Click **Authorize access** → choose your account →
    **Advanced** → **Go to Untitled project (unsafe)** → **Allow**.
    (It says "unsafe" only because Google did not check your own little script. It is your code.)
11. Copy the **Web app URL**. It looks like `https://script.google.com/macros/s/AKfy.../exec`.
12. Send this URL to Claude. (Or paste it in `app/config.js`, at `uploadUrl: ''`.)

## Check that it works

- Open the Web app URL in your browser. You should see:
  `{"ok":true,"message":"The upload script is working."}`
- Do one demo run. A folder **"ADHD eye tracking data"** appears in your Google Drive,
  with one folder per session inside (for example `P01_2026-12-05_14-03-22`).

## Good to know

- If sending fails (for example, no internet), the 5 files are **downloaded** on the participant's computer instead, like before. Ask them to send you the files.
- For your own test runs, add `nosend=1` to the address, so your Drive does not fill up with tests:
  `.../app/?demo=1&nosend=1`
- The key `adhd-study-2026` must be the same in `Code.gs` and `app/config.js`. It only stops random visitors. It is not a real password.
- If you change `Code.gs` later: **Deploy → Manage deployments → pencil icon → Version: New version → Deploy**. The URL stays the same.
