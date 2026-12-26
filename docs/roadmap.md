# Entwicklungsplan

Die [VM-Abnahmen für 0.1 bis 0.3](labor.md) auf OpenWrt 25.12.7 x86-64 sind bestanden. Nächster Meilenstein ist 0.4. Die schreibgeschützte Vorschau ist bereits in 0.3-r2 enthalten. Für das Gruppenmodell ist ein separater Sitzungstest mit Traffic Rules bestanden. Bedienoberfläche, Paketberechtigungen und dauerhafte Übernahme stehen noch aus. Jede Stufe setzt die Abnahme der vorherigen voraus.

| Version | Lieferumfang | Nachweis |
|---|---|---|
| 0.1 | Eigenes Paket, Menü und Startseite | SDK-Build, VM-Installation, Entfernung und unveränderte Firewall |
| 0.2 | Lesende Zonen- und Regelliste | 2 Zonen und 9 Regeln mit Standard-LuCI abgeglichen. Deaktivierte Regeln und unbekannte Optionen offline geprüft |
| 0.3 | Suchbarer Katalog mit mindestens 20 Diensten | 21 Dienste, Suche und Vorschau in Deutsch und Englisch, ACL nur lesend |
| 0.4 | Assistent, Standard-Traffic-Rules und [Regelgruppen](architecture.md#regelgruppen-und-standard-luci) | A1 bis A5, A8, A9 und A11 bis A18 in isolierter VM |
| 0.5 | Zonenmatrix | Jede Zelle führt zu den zugehörigen Regeln, unklare Fälle kenntlich |
| 0.6 | Paketweg und Regelvorschau | Text und Grafik stimmen für INPUT, OUTPUT und FORWARD überein |
| 0.7 | Eigene Vorlagen | Export, Import, ungültige Daten ablehnen, A9 |
| 0.8 | Konflikte und Redundanzen | A6 und A10, keine automatische Umordnung |
| 0.9 | Simulation | A7, NEW und ESTABLISHED getrennt mit VM-Ergebnissen vergleichen |
| 1.0 | Freigabekandidat | Regressionstests, Übersetzungen, Lizenz, Kompatibilitätsmatrix und Jenkins-Build |

Später denkbar sind eine Live-Auswertung, weitere IP-Protokolle, Portbereiche und zentrale Katalogverteilung.
