// Google Apps Script: receives the 4 data files from the study app and saves them in your Google Drive.
// Setup steps: see google-drive/SETUP.md
//
// Each session gets its own folder inside "ADHD eye tracking data", for example
// "P01_2026-12-05_14-03-22", with P01_gaze.csv, P01_sentences.csv, P01_answers.csv, P01_session.json.

// Must be the same text as uploadKey in app/config.js. It only stops random visitors from
// sending files. It is not a real password (the repo is public).
const UPLOAD_KEY = 'adhd-study-2026';
const MAIN_FOLDER = 'ADHD eye tracking data';

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.key !== UPLOAD_KEY) return reply({ ok: false, error: 'wrong key' });
    const main = getOrMakeFolder(DriveApp.getRootFolder(), MAIN_FOLDER);
    const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd_HH-mm-ss');
    const safeId = String(body.participant || 'NOID').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 30) || 'NOID';
    const folder = main.createFolder(safeId + '_' + stamp);
    const saved = [];
    (body.files || []).forEach(function (f) {
      const name = String(f.name).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 80);
      folder.createFile(name, String(f.content), f.type || 'text/plain');
      saved.push(name);
    });
    return reply({ ok: true, folder: folder.getName(), saved: saved });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

// Open the web app address in a browser to check that it works.
function doGet() {
  return reply({ ok: true, message: 'The upload script is working.' });
}

function getOrMakeFolder(parent, name) {
  const found = parent.getFoldersByName(name);
  return found.hasNext() ? found.next() : parent.createFolder(name);
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
