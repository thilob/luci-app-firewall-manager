# Erster Auftrag für Codex in VS Code

Setze Meilenstein 0.1 aus docs/roadmap.md um. Lies AGENTS.md und docs/. Arbeite bis zum überprüfbaren Paketgerüst.

1. Ermittle die tatsächlichen Pfade und Git-Stände. Untersuche das Makefile, die Menüdefinition, ACLs und Views von luci-app-firewall sowie einer kleinen LuCI-App im vorhandenen Feed oder Referenzklon. Prüfe den lokalen Buildzustand. Bestehende .config und feeds.conf erhalten.
2. Erstelle luci-app-firewall-manager/ im eigenen Repository mit Makefile, eigenem Menüeintrag unter Netzwerk, minimaler ACL soweit erforderlich und einer übersetzbaren LuCI-Startansicht. Zeige den Entwicklungsstand und die geplanten Funktionen. Keine fiktiven Live-Daten, leeren Untermenüs oder Schreibrechte.
3. Ergänze einen lokalen Strukturtest für JSON, Menüpfad, View-Datei und fehlende Schreibrechte. Führe ihn und die Katalogtests aus. Dokumentiere die genauen Befehle in docs/development.md.
4. Ist der Feed bereits eingebunden und der Buildbaum vorbereitet, kompiliere nur dieses Paket. Andernfalls dokumentiere die konkret fehlenden Schritte für den vorgefundenen Stand. Keine automatische Feedumstellung, kein make world, kein Flashen. Bei fehlender VM eine manuelle Prüfliste liefern.
5. Berichte über Dateien, Tests, Build und offene Punkte. Aktualisiere die Roadmap nur für nachgewiesene Ergebnisse. Beende die Arbeit nach 0.1.

Abnahme in einer Test-VM
- Das Paket lässt sich installieren. Netzwerk → Firewall Manager lädt ohne JavaScript-Fehler.
- Die bisherige Firewallseite bleibt erreichbar. Die Prüfsumme von /etc/config/firewall bleibt nach Installation, Seitenaufruf und Entfernung gleich.
- Nach Entfernen verschwindet nur der eigene Eintrag. Keine neue ausstehende UCI-Änderung.
