/** Romanian for the sidebar area. Key = the exact English text used in t()/tr(). */
const ro: Record<string, string> = {
  // Sidebar
  "An agent is waiting for you": "Un agent te așteaptă",
  "An agent is working": "Un agent lucrează",
  waiting: "te așteaptă",
  working: "lucrează",
  "{name} is no longer in a group": "{name} nu mai este într-un grup",
  "Remove {name} from ORBIT?": "Elimini {name} din ORBIT?",
  "ORBIT forgets the project and its session history. The folder and its files stay on disk untouched.":
    "ORBIT uită proiectul și istoricul sesiunilor lui. Folderul și fișierele rămân neatinse pe disc.",
  Remove: "Elimină",
  "Folder not found: {path}": "Folder negăsit: {path}",
  "Start agent here": "Pornește un agent aici",
  "Open folder": "Deschide folderul",
  "Rename…": "Redenumește…",
  Unpin: "Anulează fixarea",
  "Pin to top": "Fixează sus",
  "Move to {name}": "Mută în {name}",
  "New group with this project…": "Grup nou cu acest proiect…",
  "Remove from group": "Scoate din grup",
  "Remove from ORBIT": "Elimină din ORBIT",
  "{name}: one agent across {n} projects": "{name}: un agent pentru {n} proiecte",
  "Collapse group": "Restrânge grupul",
  "Expand group": "Extinde grupul",
  "Start group agent": "Pornește agentul de grup",
  "Edit group…": "Editează grupul…",
  Collapse: "Restrânge",
  Expand: "Extinde",
  "Empty: right-click → Edit group": "Gol: clic dreapta → Editează grupul",
  Dashboard: "Dashboard",
  "{n} agents waiting for you": "{n} agenți te așteaptă",
  "{n} agent waiting for you": "{n} agent te așteaptă",
  Projects: "Proiecte",
  "Add project or group": "Adaugă proiect sau grup",
  "Add project…": "Adaugă proiect…",
  "New group…": "Grup nou…",
  "Drop here to remove from the group": "Plasează aici pentru a scoate din grup",
  "Drop to start a new group": "Plasează aici pentru un grup nou",
  "Add project": "Adaugă proiect",
  Settings: "Setări",

  // Command palette
  "Command palette": "Paleta de comenzi",
  "Switch projects and run commands": "Schimbă proiectul și rulează comenzi",
  "Go to a project or run a command…": "Mergi la un proiect sau rulează o comandă…",
  "No results.": "Niciun rezultat.",
  "Running agents": "Agenți activi",
  Actions: "Acțiuni",
  "Start agent in {name}": "Pornește un agent în {name}",
  "View changes": "Vezi modificările",
  "Stop “{title}”?": "Oprești „{title}”?",
  "The agent gets Ctrl+C, then its process tree ends. Files are not touched.":
    "Agentul primește Ctrl+C, apoi procesele lui se închid. Fișierele nu sunt atinse.",
  Stop: "Oprește",
  "Stop “{title}”": "Oprește „{title}”",
  "Agents re-scanned": "Agenții au fost redetectați",
  "Re-scan agents": "Redetectează agenții",
  "Toggle light / dark": "Comută luminos / întunecat",

  // Group dialog
  "Delete the group “{name}”?": "Ștergi grupul „{name}”?",
  "Only the group goes away. Its projects stay in ORBIT (ungrouped) and nothing on disk is touched.":
    "Dispare doar grupul. Proiectele lui rămân în ORBIT (fără grup) și nimic de pe disc nu este atins.",
  "Delete group": "Șterge grupul",
  "Edit group": "Editează grupul",
  "New group": "Grup nou",
  "A group agent can read and change every project in the group at once, e.g. “check that all these sites have the same structure”.":
    "Un agent de grup poate citi și modifica toate proiectele din grup deodată, de ex. „verifică dacă toate aceste site-uri au aceeași structură”.",
  "{n} project selected": "{n} proiect selectat",
  "{n} projects selected": "{n} proiecte selectate",
  Cancel: "Anulează",
  Save: "Salvează",
  "Create group": "Creează grupul",
  "Group name, e.g. Satellite sites": "Numele grupului, de ex. Site-uri satelit",
  "moves from {name}": "se mută din {name}",
  "in {name}": "în {name}",

  // Rename dialog
  "Rename project": "Redenumește proiectul",
  "Only the name shown in ORBIT changes. The folder": "Se schimbă doar numele afișat în ORBIT. Folderul",
  "stays as it is.": "rămâne neschimbat.",
  Rename: "Redenumește",

  // App
  "Something went wrong in this view": "Ceva n-a mers bine în această vedere",
  "Running agents are not affected. Reload the window to continue.": "Agenții activi nu sunt afectați. Reîncarcă fereastra ca să continui.",
  "Reload window": "Reîncarcă fereastra",
  "Add a project to start": "Adaugă un proiect ca să începi",
  "Pick a folder you work in. Each project gets its own agent tabs, and you can switch between projects with one click or Ctrl+1…9.":
    "Alege un folder în care lucrezi. Fiecare proiect are propriile file de agenți, iar între proiecte treci cu un clic sau cu Ctrl+1…9.",
  "Tip: right-click a folder in Explorer → Open in ORBIT (enable it in Settings).":
    "Sfat: clic dreapta pe un folder în Explorer → Open in ORBIT (activează din Setări).",
  "Added {name}": "Am adăugat {name}",
  "Could not open folder": "Folderul nu a putut fi deschis",
  Free: "Liber",
  "Agents not tied to any project, started in your user folder": "Agenți care nu țin de niciun proiect, porniți în folderul tău de utilizator",
};

export default ro;
