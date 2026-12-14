# ChronicleDesk: Quality-of-Life-Playtest

> Historischer Testbericht zu f404dda. Die Befunde beschreiben diesen Stand. Vor einer Umsetzung am aktuellen Stand erneut pruefen.

Getestet: lokaler Stand f404dda, Chrome bei 1280 × 800, 390 × 720 und 360 × 640, Solo sowie ein Host und zwei Gäste über lokales WebRTC. Kein Test auf einem physischen Handy oder über Metered im Internet.

## P0: Spielfehler und Textverlust verhindern

1. **Aktiver Solo-Charakter ist unsichtbar und an die Würfelauswahl gekoppelt.** Quick Playtest öffnen, einen weiteren Bogen speichern und im Aktionsmodus schreiben. „I check the corridor“ wird als Debug Character 1 verbucht, nicht als Rowan. Ohne Vorauswahl verlangt die App bei mehreren Bögen, die Figur über „Roll“ auszuwählen. Der Toolbar-Wurf zeigt beim Start außerdem einen manuellen Pool von 3d10, obwohl der Beispieltext 5d10 für Rowans Probe nennt. **Fix:** sichtbarer aktiver Charakter direkt am Composer, unabhängig von Ziel und Quelle eines Wurfs. Speichern eines Bogens oder Würfeln für einen NSC ändert ihn nicht. Die Figur beim Absenden im Journal überprüfen.
2. **Ungesendete Entwürfe gehen verloren.** Text eingeben, Seite neu laden und dieselbe Chronik wieder öffnen: Das Feld war an allen drei Größen leer. **Fix:** lokale Entwürfe pro Chronik und Rolle speichern; Schreibmodus und Empfänger erhalten. Bei privaten Entwürfen niemals still auf öffentlich umschalten. Erst nach bestätigtem Versand löschen.

## P1: Journal und häufige Aktionen zuerst

3. **Auf 360 × 640 bleibt zu wenig Chat.** Im Solo-Start hatte das Journal nur 112 px Höhe. Die Toolbar war mit 125 px höher als das Journal; „Current turn“ war auch ohne offenen Zug 136 px hoch. Der Sendebutton lag teilweise unter dem sichtbaren Rand. **Fix:** leeren Zugstatus kompakt anzeigen, weniger genutzte Werkzeuge bündeln, den Composer im erreichbaren Bereich halten. Akzeptanz: Bei 360 × 640 ist der Senden-Button vollständig sichtbar und die Journalfläche wächst.
4. **Das Charakterblatt ist auf dem Handy ein langes Formular.** Bei 390 × 720 hat der Dialog rund 6.000 px Scrollinhalt; Speichern steht ganz unten. Auch die Gastansicht benutzt graue Formularfelder. **Fix:** kompakte Lesesicht mit Poolständen und Dots; Bearbeiten separat, gruppiert und mit festen Speichern-/Schließen-Aktionen.
5. **Der Würfeldialog ist trotz Zwei-Klick-Auswahl lang.** Bei 390 × 720 rund 1.530 px Inhalt. Der feste Fuß hält den Würfelbutton sichtbar, aber viele Fähigkeiten, Schwierigkeit und Anlass liegen zunächst außerhalb der Ansicht. Schon am Desktop schiebt sich der Fuß über den Anlass. **Fix:** Trait-Chips behalten, aber eine kompakte Leiste mit Figur/Ziel, Pool und Schwierigkeit ergänzen; Ability-Gruppen umschaltbar und Anlass optional einklappbar machen.

## P2: Sicherheit, Rückmeldung und weniger visuelles Gewicht

6. **Adressaten sind beim Schreiben und Bearbeiten nicht deutlich genug.** Gastmodus benutzt Symbole und Farbwechsel; „Edit message“ nennt den bisherigen Empfänger nicht. Im Co-op-Test blieben private Änderungen bei der richtigen Nachricht privat. **Fix:** dauerhaft „An alle“ oder „Nur Storyteller“ neben Senden; beim Bearbeiten alten Empfänger anzeigen und beibehalten.
7. **Sekundäre Aktionen stehen neben fast jeder Nachricht.** Edit/Delete konkurrieren visuell mit der Erzählung. Der Gast hat zusätzlich eine standardmäßig offene Sidebar mit vor allem technischen Details. **Fix:** Nachrichtenaktionen in ein per Tastatur und Touch zugängliches Menü, Verbindungsdetails einklappbar lassen und Zustandsanzeige im Header belassen.
8. **Ressourcen liegen zwei Dialoge tief.** Characters → Resources liefert nachvollziehbare Vorschau und Undo, aber Blut/WP beim Spielen zu prüfen heißt den Chat verlassen. **Fix:** aktuelle Werte am eigenen Charakter bzw. im Charakter-Kurzpanel und ein direkter Link zu Buchungen. Private Belege bleiben privat.

## Beibehalten

- Einladungs-Popover funktioniert bei geschlossener Sidebar und bleibt bei 390 px innerhalb des Fensters.
- NPC-Zitate und Würfelbelege sind visuell gut von Szenentext zu unterscheiden.
- Esc schließt den Würfeldialog und gibt den Tastaturfokus zum Würfelbutton zurück.
- Charakterzuweisung, gezielte Würfelanfragen, Ablehnen, private Nachrichtenedits und Ressourcen-Undo liefen im lokalen Dreier-Co-op durch.

**Empfohlene Reihenfolge:** aktiven Charakter und Entwürfe absichern → Handy-Layout und Charakterbogen → Würfel- und Empfängerleiste. Kein Feature-Code geändert, nichts veröffentlicht.
