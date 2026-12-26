# Entwicklungsplan

Für 0.1 sind [Paketstruktur und statische Ansicht lokal geprüft](stand-0.1.md). Die Abnahme steht aus. Die Vorlagen und Katalogtests sind Vorarbeiten. Jede Stufe setzt die Abnahme der vorherigen voraus.

| Version | Lieferumfang | Nachweis |
|---|---|---|
| 0.1 | Eigenes Paket, Menü und Startseite | Offen sind Build, VM-Installation, Entfernung und unveränderte Firewall |
| 0.2 | Lesende Zonen- und Regelliste | Mit Standard-LuCI abgleichen, deaktivierte und unbekannte Optionen erhalten |
| 0.3 | Suchbarer Katalog mit mindestens 20 Diensten | Schema, Suche nach Port und Dienst, keine Schreibrechte |
| 0.4 | Assistent und Standard-Traffic-Rules | A1 bis A5, A8, A9 und A11 in isolierter VM |
| 0.5 | Zonenmatrix | Jede Zelle führt zu den zugehörigen Regeln, unklare Fälle kenntlich |
| 0.6 | Paketweg und Regelvorschau | Text und Grafik stimmen für INPUT, OUTPUT und FORWARD überein |
| 0.7 | Eigene Vorlagen | Export, Import, ungültige Daten ablehnen, A9 |
| 0.8 | Konflikte und Redundanzen | A6 und A10, keine automatische Umordnung |
| 0.9 | Simulation | A7, NEW und ESTABLISHED getrennt mit VM-Ergebnissen vergleichen |
| 1.0 | Freigabekandidat | Regressionstests, Übersetzungen, Lizenz, Kompatibilitätsmatrix und Jenkins-Build |

Später denkbar sind eine Live-Auswertung, weitere IP-Protokolle, Portbereiche und zentrale Katalogverteilung.
