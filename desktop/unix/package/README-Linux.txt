ChronicleDesk for Linux
=======================

Start
-----
Open a terminal in this folder and run:

  ./ChronicleDesk

The app opens in your browser at http://127.0.0.1:4173/. Keep the terminal open
while you play; close it (or press Ctrl+C) to quit.

To get a "ChronicleDesk" entry in your app menu, run once:

  ./install-desktop-entry.sh

In the terminal window
----------------------
  o  open the app in your browser again
  l  share the guest page on your local network (on/off)
  k  set or remove the OpenAI / Anthropic API key
  q  quit

Run ./ChronicleDesk --help for command-line options.
API keys are stored in ~/.config/ChronicleDesk and are only readable by your user.
They are never sent to the browser. Your chronicles are saved in the browser.
