/** Romanian for the project / group page. Key = the exact English text used in t()/tr(). */
const ro: Record<string, string> = {
  // Starting agents
  "No agent is installed": "Niciun agent instalat",
  "Install Claude Code (or another CLI), then re-scan in Settings → Agents.": "Instalează Claude Code (sau alt CLI), apoi caută din nou în Setări → Agenți.",
  "This group has no projects yet": "Grupul nu are încă proiecte",
  "Right-click the group → Edit group to add some.": "Click dreapta pe grup → Editează grupul ca să adaugi.",
  "Earlier conversation": "Conversație anterioară",
  "Started {n} agents, one per project": "Am pornit {n} agenți, câte unul în fiecare proiect",
  "Started 1 agent": "Am pornit 1 agent",
  "Follow them on the Dashboard or under each project in the sidebar.": "Îi urmărești în Dashboard sau sub fiecare proiect, în bara din stânga.",
  "Write the task first: each project gets its own agent with it.": "Scrie întâi sarcina: fiecare proiect primește propriul agent cu ea.",
  "Prompt saved": "Prompt salvat",

  // Start panel
  "What should the agent do across {name}?": "Ce să facă agentul în {name}?",
  "What should the agent do?": "Ce să facă agentul?",
  "No projects in this group yet.": "Grupul nu are încă proiecte.",
  "One agent for the whole group": "Un singur agent pentru tot grupul",
  "Sees every project at once. Good for comparing them, e.g. “check they have the same structure”.":
    "Vede toate proiectele deodată. Bun pentru comparații, de ex. „verifică să aibă aceeași structură”.",
  "One agent in each project": "Câte un agent în fiecare proiect",
  "The same task, {n} separate agents working in parallel.": "Aceeași sarcină, {n} agenți separați care lucrează în paralel.",
  "Describe the task for all these projects and press Enter… (Shift+Enter for a new line)":
    "Descrie sarcina pentru toate aceste proiecte și apasă Enter… (Shift+Enter pentru rând nou)",
  "Describe the task and press Enter… (Shift+Enter for a new line, or leave empty and just start)":
    "Descrie sarcina și apasă Enter… (Shift+Enter pentru rând nou, sau lasă gol și pornește direct)",
  "No agent installed": "Niciun agent instalat",
  "Save prompt": "Salvează promptul",
  "Save for this project": "Salvează pentru acest proiect",
  "Save for this group": "Salvează pentru acest grup",
  "Save for all projects": "Salvează pentru toate proiectele",
  Start: "Pornește",
  "Claude's list of earlier conversations in this folder, including the ones from VS Code or a terminal":
    "Lista lui Claude cu conversațiile anterioare din acest folder, inclusiv cele din VS Code sau din terminal",
  "Or continue an earlier conversation": "Sau continuă o conversație mai veche",
  "Saved prompts": "Prompturi salvate",
  all: "toate",
  "Delete saved prompt": "Șterge promptul salvat",
  Ideas: "Idei",
  "Earlier sessions": "Sesiuni anterioare",
  "Ctrl+Tab switches between sessions. Right-click a project for Rename. Drag projects onto a group to add them.":
    "Ctrl+Tab trece de la o sesiune la alta. Click dreapta pe un proiect ca să-l redenumești. Trage proiectele peste un grup ca să le adaugi.",

  // Ideas
  "Explain how this project is structured": "Explică-mi cum e structurat proiectul",
  "Review my uncommitted changes": "Verifică modificările mele necomise",
  "Find and fix the build or lint errors": "Găsește și repară erorile de build sau lint",
  "Update the dependencies safely": "Actualizează dependențele în siguranță",
  "Check that all projects have the same structure and list the differences": "Verifică dacă toate proiectele au aceeași structură și listează diferențele",
  "Compare the config files across these projects": "Compară fișierele de configurare între aceste proiecte",
  "Apply the same change in every project": "Aplică aceeași modificare în fiecare proiect",
  "Find code that is duplicated across these projects": "Găsește codul duplicat între aceste proiecte",

  // Tabs, panes, ended sessions
  "Close tab": "Închide tab-ul",
  "The agent exited with an error (code {code}).": "Agentul s-a oprit cu o eroare (cod {code}).",
  "This session has ended.": "Sesiunea s-a încheiat.",
  "Resume conversation": "Reia conversația",
  Continue: "Continuă",
  "Start fresh": "Pornește de la zero",
  "Working…": "Lucrează…",
  "Waiting for you": "Te așteaptă",
  Idle: "Inactiv",
  Finished: "Terminat",
  Stopped: "Oprit",
  "Exited with an error": "Oprit cu eroare",
  "Images the agent made, read or mentioned": "Imaginile pe care agentul le-a făcut, citit sau menționat",
  Images: "Imagini",
  "Close this pane (the session keeps running)": "Închide panoul (sesiunea continuă să ruleze)",
  "New agent": "Agent nou",
  "Close pane": "Închide panoul",

  // Status bar
  "Open folder": "Deschide folderul",
  "1 project": "1 proiect",
  "{n} projects": "{n} proiecte",
  "{n} changed": "{n} modificate",
  "{n} working": "{n} lucrează",
  "{n} waiting for you": "{n} te așteaptă",
  "No agents running": "Niciun agent pornit",

  // Top bar
  "Open website": "Deschide site-ul",
  "Looking…": "Caut…",
  "No address found. Start the dev server from an agent (e.g. “run npm run dev”) and it shows up here.":
    "N-am găsit nicio adresă. Pornește serverul de dezvoltare dintr-un agent (de ex. „rulează npm run dev”) și apare aici.",
  "Stop “{title}”?": "Oprești „{title}”?",
  "Closing a running tab stops the agent (Ctrl+C, then its process tree ends). Files are not touched. You can resume the conversation later.":
    "Dacă închizi un tab care rulează, agentul se oprește (Ctrl+C, apoi procesele lui se închid). Fișierele nu sunt atinse. Poți relua conversația mai târziu.",
  "Stop and close": "Oprește și închide",
  "Delete this session?": "Ștergi sesiunea?",
  "Removes it and its saved output from ORBIT. Project files are not touched.": "O scoate din ORBIT, împreună cu ce a afișat. Fișierele proiectului nu sunt atinse.",
  Delete: "Șterge",
  "Back to one pane": "Înapoi la un singur panou",
  "Split: two sessions side by side": "Împarte: două sesiuni una lângă alta",
  "Toggle split view": "Comută vizualizarea împărțită",
  Changes: "Modificări",
  "Open in VS Code": "Deschide în VS Code",
  "Edit group": "Editează grupul",
  "More options": "Mai multe opțiuni",
  "Rename project…": "Redenumește proiectul…",
  "New session with options…": "Sesiune nouă cu opțiuni…",
  "Stop session": "Oprește sesiunea",
  "Delete session": "Șterge sesiunea",
};

export default ro;
