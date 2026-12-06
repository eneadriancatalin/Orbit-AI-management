/** Romanian for the settings area. Key = the exact English text used in t()/tr(). */
const ro: Record<string, string> = {
  // Navigation
  "Settings": "Setări",
  "General": "General",
  "Agents": "Agenți",
  "Terminal": "Terminal",
  "Keyboard Shortcuts": "Scurtături de tastatură",
  "Saved": "Salvat",

  // General
  "Appearance": "Aspect",
  "ORBIT is designed dark-first. Light and system themes are fully supported.":
    "ORBIT e gândit în primul rând pentru tema întunecată. Tema luminoasă și cea de sistem sunt complet suportate.",
  "Theme": "Temă",
  "Dark": "Întunecată",
  "Light": "Luminoasă",
  "System": "Sistem",
  "Language": "Limbă",
  "Default project directory": "Dosarul implicit pentru proiecte",
  "Where the Add Project folder picker opens.": "Unde se deschide selectorul de dosar la Adaugă proiect.",
  "Leave empty to use the system default.": "Lasă gol pentru a folosi dosarul implicit al sistemului.",
  "e.g. D:\\Projects": "ex. D:\\Proiecte",
  "Save": "Salvează",
  "Browse…": "Răsfoiește…",
  "Notifications": "Notificări",
  "When ORBIT is in the background (or you're on another project) and an agent needs you or finishes.":
    "Când ORBIT e în fundal (sau ești pe alt proiect) și un agent are nevoie de tine sau termină.",
  "Windows notification": "Notificare Windows",
  "Clicking ORBIT right after a notification opens that session.":
    "Dacă dai clic pe ORBIT imediat după o notificare, se deschide sesiunea respectivă.",
  "Sound": "Sunet",
  "A short chime: two notes when an agent waits for you, one when it finishes.":
    "Un semnal scurt: două note când un agent te așteaptă, una când termină.",

  // Explorer integration
  "“Open in ORBIT” added to Explorer": "„Open in ORBIT” a fost adăugat în Explorer",
  "“Open in ORBIT” removed from Explorer": "„Open in ORBIT” a fost eliminat din Explorer",
  "Right-click any folder (on Windows 11: Show more options).":
    "Clic dreapta pe orice dosar (pe Windows 11: Afișați mai multe opțiuni).",
  "Explorer integration": "Integrare cu Explorer",
  "Adds {item} when you right-click a folder, or the empty space inside one. The folder is added as a project (if it isn’t already) and opened in ORBIT.":
    "Adaugă {item} când dai clic dreapta pe un dosar sau în spațiul gol din interiorul lui. Dosarul e adăugat ca proiect (dacă nu e deja) și deschis în ORBIT.",
  "Open in ORBIT": "Open in ORBIT",
  "Per-user, no admin rights. On Windows 11 it appears under “Show more options”.":
    "Doar pentru utilizatorul curent, fără drepturi de administrator. Pe Windows 11 apare la „Afișați mai multe opțiuni”.",
  "Show “Open in ORBIT” in the folder context menu": "Afișează „Open in ORBIT” în meniul contextual al dosarelor",
  "Available in the Windows desktop app.": "Disponibil în aplicația desktop pentru Windows.",
  "Registered for a different ORBIT location. Turn off and on again to update it.":
    "Înregistrat pentru altă locație ORBIT. Dezactivează și reactivează pentru actualizare.",
  "Off": "Dezactivat",

  // Agents
  "{name} saved": "{name} a fost salvat",
  "Detected v{version}": "Detectat v{version}",
  "{name} saved, but not detected": "{name} a fost salvat, dar nu a fost detectat",
  "Executable": "Executabil",
  "Auto-detect from PATH": "Detectare automată din PATH",
  "Choose the {name} executable": "Alege executabilul {name}",
  "Default model": "Model implicit",
  "Agent default": "Implicit agentului",
  "Extra arguments": "Argumente suplimentare",
  "e.g. --verbose": "ex. --verbose",
  "Paths are validated; arguments are passed as separate tokens, never through a shell.":
    "Căile sunt validate; argumentele sunt transmise ca elemente separate, niciodată printr-un shell.",
  "Remove {name}?": "Elimini {name}?",
  "ORBIT forgets this custom agent. Existing session history is kept.":
    "ORBIT uită acest agent personalizat. Istoricul sesiunilor existente se păstrează.",
  "Remove agent": "Elimină agentul",
  "Remove": "Elimină",
  "{name} added": "{name} a fost adăugat",
  "Custom agents": "Agenți personalizați",
  "Register any CLI-based coding agent. ORBIT validates the executable (absolute path to an .exe, .cmd or .bat) and runs it directly in a terminal, without a shell.":
    "Înregistrează orice agent de programare bazat pe CLI. ORBIT validează executabilul (cale absolută către un .exe, .cmd sau .bat) și îl rulează direct într-un terminal, fără shell.",
  "Custom agents run interactively; ORBIT can’t resume their conversations.":
    "Agenții personalizați rulează interactiv; ORBIT nu le poate relua conversațiile.",
  "Add agent": "Adaugă agent",
  "Name": "Nume",
  "e.g. Aider": "ex. Aider",
  "Choose the agent executable": "Alege executabilul agentului",
  "Arguments": "Argumente",
  "optional": "opțional",
  "ORBIT looks for each CLI on your PATH and in common install locations, then asks it for its version. Capabilities differ per provider.":
    "ORBIT caută fiecare CLI în PATH și în locațiile obișnuite de instalare, apoi îi cere versiunea. Capabilitățile diferă de la un furnizor la altul.",
  "{n} of {total} detected": "{n} din {total} detectați",
  "Agents re-scanned": "Agenții au fost rescanați",
  "Scanning…": "Se scanează…",
  "Re-scan": "Rescanează",
  "custom": "personalizat",
  "Installed": "Instalat",
  "Broken install": "Instalare defectă",
  "Not found": "Negăsit",
  "Not found on PATH.": "Nu a fost găsit în PATH.",
  "Fix:": "Remediere:",
  "Install:": "Instalare:",
  "resume": "reluare",
  "continue": "continuare",
  "headless": "headless",
  "models": "modele",
  "Documentation": "Documentație",
  "Close": "Închide",
  "Configure": "Configurează",

  // Terminal
  "Enter a number between {min} and {max}.": "Introdu un număr între {min} și {max}.",
  "Applies to every session terminal immediately.": "Se aplică imediat tuturor terminalelor de sesiune.",
  "Saved automatically.": "Se salvează automat.",
  "Font family": "Font",
  "Falls back to Geist Mono, then Consolas.": "Dacă lipsește, se folosește Geist Mono, apoi Consolas.",
  "Font size": "Mărimea fontului",
  "Cursor style": "Stilul cursorului",
  "Block": "Bloc",
  "Bar": "Bară",
  "Underline": "Subliniere",
  "Cursor blink": "Cursor care clipește",
  "Scrollback": "Istoric derulare",
  "Lines kept per terminal. ORBIT also saves the last 4 MB of output per session.":
    "Linii păstrate pentru fiecare terminal. ORBIT salvează și ultimii 4 MB de output pentru fiecare sesiune.",

  // Git
  "This worktree has uncommitted changes": "Acest worktree are modificări necomise",
  "Removing it permanently deletes those changes. Commit or copy anything you want to keep first. The branch itself is kept.":
    "Dacă îl elimini, acele modificări se șterg definitiv. Fă commit sau copiază mai întâi ce vrei să păstrezi. Branch-ul se păstrează.",
  "Continue": "Continuă",
  "Delete uncommitted changes?": "Ștergi modificările necomise?",
  "Delete worktree and changes": "Șterge worktree-ul și modificările",
  "Remove worktree?": "Elimini worktree-ul?",
  "The folder is removed; the branch is kept.": "Dosarul se elimină; branch-ul se păstrează.",
  "Remove worktree": "Elimină worktree-ul",
  "Worktree removed": "Worktree eliminat",
  "Session worktrees": "Worktree-uri de sesiune",
  "Worktrees ORBIT created for sessions. Nothing is removed automatically.":
    "Worktree-uri create de ORBIT pentru sesiuni. Nimic nu se elimină automat.",
  "No worktrees yet. Enable “Isolated Git worktree” when starting a session.":
    "Încă nu există worktree-uri. Activează „Isolated Git worktree” când pornești o sesiune.",
  "unknown project": "proiect necunoscut",
  "missing": "lipsă",
  "uncommitted": "necomis",
  "clean": "curat",
  "Open": "Deschide",
  "Worktrees": "Worktree-uri",
  "Isolated worktrees let several agents work on one repository without touching your checkout.":
    "Worktree-urile izolate permit mai multor agenți să lucreze în același repository fără să-ți atingă checkout-ul.",
  "ORBIT never merges, deletes or overwrites anything without asking.":
    "ORBIT nu face merge, nu șterge și nu suprascrie nimic fără să întrebe.",
  "Worktree directory": "Dosarul pentru worktree-uri",
  "Empty = ~/.orbit/worktrees": "Gol = ~/.orbit/worktrees",
  "Prefix branches with orbit/": "Prefixează branch-urile cu orbit/",
  "e.g. orbit/fix-flaky-tests": "ex. orbit/fix-flaky-tests",
  "Cleanup after session": "Curățare după sesiune",
  "A worktree with uncommitted changes is never removed without a second confirmation.":
    "Un worktree cu modificări necomise nu e eliminat niciodată fără o a doua confirmare.",
  "Ask every time": "Întreabă de fiecare dată",
  "Keep worktrees": "Păstrează worktree-urile",

  // Shortcuts
  "Keyboard shortcuts": "Scurtături de tastatură",
  "ORBIT is built to be driven from the keyboard.": "ORBIT e făcut să fie folosit de la tastatură.",
  "Switch to project 1…9": "Comută la proiectul 1…9",
  "New agent in the current project": "Agent nou în proiectul curent",
  "Next / previous agent tab": "Tab-ul de agent următor / anterior",
  "Go to a project / run a command": "Mergi la un proiect / rulează o comandă",
  "Search in terminal": "Caută în terminal",
  "Show shortcuts": "Arată scurtăturile",

  // Update
  "Update ORBIT to {version}?": "Actualizezi ORBIT la {version}?",
  "{n} running agents will be stopped. You can resume them after the restart.":
    "{n} agenți activi vor fi opriți. Îi poți relua după repornire.",
  "1 running agent will be stopped. You can resume it after the restart.":
    "1 agent activ va fi oprit. Îl poți relua după repornire.",
  "ORBIT downloads the update, installs it and restarts by itself.":
    "ORBIT descarcă actualizarea, o instalează și repornește singur.",
  "Update and restart": "Actualizează și repornește",
  "Update to {version}": "Actualizează la {version}",
  "Updating… {pct}%": "Se actualizează… {pct}%",
  Phone: "Telefon",
  Copied: "Copiat",
  "Phone access": "Acces de pe telefon",
  "See your agents and write to them from your phone. The agents keep running on this PC; the phone reaches it through Tailscale, a free private network between your devices.":
    "Vezi agenții și scrie-le de pe telefon. Agenții rulează tot pe acest PC; telefonul ajunge la el prin Tailscale, o rețea privată gratuită între dispozitivele tale.",
  "Anyone with your unlocked phone can type into your agents. A new key unpairs every phone.":
    "Oricine are telefonul tău deblocat poate scrie agenților. O cheie nouă dezasociază toate telefoanele.",
  "Allow phone access": "Permite accesul de pe telefon",
  "Only devices on your Tailscale network, and only with the pairing key.": "Doar dispozitivele din rețeaua ta Tailscale și doar cu cheia de asociere.",
  "Tailscale isn't running on this PC.": "Tailscale nu rulează pe acest PC.",
  "Install Tailscale on this PC and on your phone (tailscale.com/download).": "Instalează Tailscale pe acest PC și pe telefon (tailscale.com/download).",
  "Sign in with the same account on both.": "Conectează-te cu același cont pe amândouă.",
  "Come back here: the QR code appears.": "Revino aici: apare codul QR.",
  "Check again": "Verifică din nou",
  "Turn on Tailscale on your phone.": "Pornește Tailscale pe telefon.",
  "Scan the code with the phone camera and open the link.": "Scanează codul cu camera telefonului și deschide linkul.",
  "In the browser menu choose “Add to Home screen”: ORBIT opens like an app.": "Din meniul browserului alege „Adaugă pe ecranul de pornire”: ORBIT se deschide ca o aplicație.",
  "New key": "Cheie nouă",
  "If Windows asks whether ORBIT may use the network, allow it (private networks are enough).": "Dacă Windows întreabă dacă ORBIT poate folosi rețeaua, permite (rețelele private sunt de ajuns).",
  "Notifications on the phone": "Notificări pe telefon",
  "When an agent waits for you or is done and ORBIT isn't in front, your phone gets a notification too, through the free ntfy app. Tapping it opens the session.":
    "Când un agent te așteaptă sau a terminat și ORBIT nu e în față, primești notificare și pe telefon, prin aplicația gratuită ntfy. Apăsând pe ea se deschide sesiunea.",
  "The text passes through ntfy.sh. The topic is secret: only someone who knows it can read it.": "Textul trece prin ntfy.sh. Topicul e secret: doar cine îl știe îl poate citi.",
  "Send notifications to the phone": "Trimite notificări pe telefon",
  "Install the ntfy app on your phone (Google Play or App Store).": "Instalează aplicația ntfy pe telefon (Google Play sau App Store).",
  "Tap + and subscribe to this topic:": "Apasă + și abonează-te la topicul:",
  "Phone notifications work.": "Notificările pe telefon merg.",
  "Test notification sent": "Notificare de test trimisă",
  "Send a test notification": "Trimite o notificare de test",
};

export default ro;
