ChronicleDesk for macOS
=======================

Start
-----
Double-click "Start ChronicleDesk.command". A Terminal window opens and the app
opens in your browser at http://127.0.0.1:4173/. Keep the Terminal window open
while you play; close it (or press Ctrl+C) to quit.

The first start (the app is not signed by Apple)
------------------------------------------------
macOS may say the file "cannot be opened" or is "from an unidentified developer".
Pick one of these once:

  a) Open System Settings > Privacy & Security, scroll down and click
     "Open Anyway" next to the ChronicleDesk message, then double-click again.

  b) Or open Terminal and run (adjust the folder if you moved it):
       xattr -dr com.apple.quarantine ~/Downloads/ChronicleDesk
     Then double-click "Start ChronicleDesk.command".

In the Terminal window
----------------------
  o  open the app in your browser again
  l  share the guest page on your local network (on/off)
  k  set or remove the OpenAI / Anthropic API key
  q  quit

API keys are stored in ~/Library/Application Support/ChronicleDesk and are only
readable by your user. They are never sent to the browser.
Your chronicles are saved in the browser, exactly like on Windows.
