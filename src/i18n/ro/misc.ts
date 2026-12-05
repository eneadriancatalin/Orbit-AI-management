/** Romanian for the misc area. Key = the exact English text used in t()/tr(). */
const ro: Record<string, string> = {
  // Diff dialog
  "Binary file": "Fișier binar",
  "ORBIT doesn't render binary diffs.": "ORBIT nu afișează diff-uri binare.",
  "No textual changes": "Nicio modificare de text",
  "The file differs only in mode or is empty.": "Fișierul diferă doar prin permisiuni sau este gol.",
  "Diff truncated at 512 KB.": "Diff trunchiat la 512 KB.",
  "Commit {n} files to {branch}?": "Faci commit pentru {n} fișiere pe {branch}?",
  "Commit {n} file to {branch}?": "Faci commit pentru {n} fișier pe {branch}?",
  "Commit {n} files?": "Faci commit pentru {n} fișiere?",
  "Commit {n} file?": "Faci commit pentru {n} fișier?",
  "Every change shown here is staged and committed with “{message}”. Nothing is pushed.":
    "Toate modificările afișate aici sunt adăugate în stage și incluse în commit cu „{message}”. Nu se face push.",
  Commit: "Commit",
  "Committed {hash}": "Commit {hash} creat",
  "Not pushed. Push from your Git tool when you're ready.": "Fără push. Fă push din aplicația ta Git când ești gata.",
  Changes: "Modificări",
  "vs {branch}": "față de {branch}",
  Refresh: "Reîmprospătează",
  Close: "Închide",
  "No changes in this session's working tree.": "Nicio modificare în directorul de lucru al acestei sesiuni.",
  "ORBIT never commits, merges or pushes on its own.": "ORBIT nu face niciodată singur commit, merge sau push.",
  "Commit message…": "Mesaj de commit…",
  "Commit {n} files": "Commit {n} fișiere",
  "Commit {n} file": "Commit {n} fișier",

  // New session dialog
  "{agent} started": "{agent} a pornit",
  "Worktree on {branch}": "Worktree pe {branch}",
  "Could not start session": "Sesiunea nu a putut porni",
  "New session": "Sesiune nouă",
  "Start an AI coding agent inside one of your projects.": "Pornește un agent AI de programare într-unul dintre proiectele tale.",
  "to start": "pentru a porni",
  Cancel: "Anulează",
  "Start session": "Pornește sesiunea",
  Agent: "Agent",
  Installed: "Instalat",
  "Fix:": "Remediere:",
  ", then re-scan in Settings → Agents.": ", apoi scanează din nou în Setări → Agenți.",
  "{agent} wasn’t found. Install it with": "{agent} nu a fost găsit. Instalează-l cu",
  Project: "Proiect",
  "Add a project folder…": "Adaugă un folder de proiect…",
  "Select a project": "Alege un proiect",
  optional: "opțional",
  "Session name": "Numele sesiunii",
  "e.g. Fix flaky tests": "ex. Repară testele instabile",
  "sent to the agent when it starts": "trimis agentului la pornire",
  "Initial prompt": "Prompt inițial",
  "Describe the task for the agent… (leave empty to start an interactive session)":
    "Descrie sarcina pentru agent… (lasă gol pentru o sesiune interactivă)",
  "default: {model}": "implicit: {model}",
  "agent default if empty": "implicit al agentului dacă e gol",
  Model: "Model",
  "e.g. opus, sonnet, or a full model id": "ex. opus, sonnet sau un id complet de model",
  "model id": "id model",
  "Isolated Git worktree": "Worktree Git izolat",
  "Run the agent on its own branch and folder, without touching your checkout.":
    "Rulează agentul pe propriul branch și folder, fără să-ți atingă checkout-ul.",
  "Available for Git repositories.": "Disponibil pentru depozite Git.",
  "New branch": "Branch nou",
  From: "Din",
  "Base branch": "Branch de bază",

  // Images
  new: "nouă",
  mentioned: "menționată",
  Images: "Imagini",
  "Close images": "Închide imaginile",
  "No images yet. Screenshots and images the agent reads, writes or names in its output show up here.":
    "Nicio imagine încă. Capturile de ecran și imaginile pe care agentul le citește, le scrie sau le menționează apar aici.",
  "Open in viewer": "Deschide în vizualizator",
  "Previous image": "Imaginea anterioară",
  "Next image": "Imaginea următoare",

  // Notifications
  "{where}: the agent is waiting for you": "{where}: agentul te așteaptă",
  "{where}: the agent stopped with an error": "{where}: agentul s-a oprit cu o eroare",
  "{where}: the agent finished": "{where}: agentul a terminat",
  "{where}: the agent is done, your turn": "{where}: agentul a terminat, e rândul tău",

  // Terminal
  "Search output": "Caută în output",
  "Previous match": "Rezultatul anterior",
  "Next match": "Rezultatul următor",
  "Close search": "Închide căutarea",
  "end of saved output": "sfârșitul output-ului salvat",
  "session restarted": "sesiune repornită",

  // Status labels
  Running: "Rulează",
  "Needs input": "Te așteaptă",
  Ready: "Gata",
  Error: "Eroare",
  Completed: "Terminat",
  Stopped: "Oprit",
  Idle: "Inactiv",
};

export default ro;
