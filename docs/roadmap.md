# Entwicklungsplan

Die [VM-Abnahmen bis 1.0 RC1](labor.md) auf OpenWrt 25.12.7 x86-64 sind bestanden. Die [Kompatibilitätsmatrix](release.md) beschreibt den geprüften Umfang. Der [Freigabekandidat](https://github.com/thilob/luci-app-firewall-manager/releases/tag/v1.0-rc1-r4) ist als Vorabversion verfügbar. Eine stabile 1.0 ist noch nicht veröffentlicht.

| Version | Lieferumfang | Nachweis |
|---|---|---|
| 0.1 | Eigenes Paket, Menü und Startseite | SDK-Build, VM-Installation, Entfernung und unveränderte Firewall |
| 0.2 | Lesende Zonen- und Regelliste | 2 Zonen und 9 Regeln mit Standard-LuCI abgeglichen. Deaktivierte Regeln und unbekannte Optionen offline geprüft |
| 0.3 | Suchbarer Katalog mit mindestens 20 Diensten | 21 Dienste, Suche und Vorschau in Deutsch und Englisch, ACL nur lesend |
| 0.4 | Assistent, Standard-Traffic-Rules und [Regelgruppen](architecture.md#regelgruppen-und-standard-luci) | A1 bis A5, A8, A9 und A11 bis A18 in isolierter VM |
| 0.5 | Zonenmatrix | 31 Pfade offline, acht Zellen pro Sprache in der VM, LAN → DMZ nach Neustart mit Traffic Rules abgeglichen |
| 0.6 | Paketweg und Regelvorschau | Text und Grafik stimmen für INPUT, OUTPUT und FORWARD überein |
| 0.7 | Eigene Vorlagen | Ableiten, Export, Import, ungültige Daten ablehnen, Versionen und A9 |
| 0.8 | Konflikte und Redundanzen | 58 Offline-Fälle, A6 und A10 in beiden Sprachen, unveränderte Reihenfolge in Traffic Rules |
| 0.9 | Simulation | 39 Offline-Fälle, A7 und Vergleich von NEW und ESTABLISHED mit INPUT-Zählern der VM |
| 1.0 | Freigabekandidat RC1 r4 | A1 bis A18, 74 Dienste in 31 Vorlagen, 222 deutsche Texte, Apache-2.0, Kompatibilitätsmatrix, lokaler Jenkins-Build und WR3000-Imagevergleich bestanden |
| 1.1 | Entwicklungsstand r2 | Gruppierung, Duplizieren, Sammelaktionen, Sortieren, Favoriten, Portlisten und Gruppenaustausch. [Laborprotokoll](labor.md#11-r2) |
| 1.2 | Netzwerkobjekte | Hosts, Netze, Bereiche und Adressgruppen mit Änderungsprüfung, Verknüpfungen und JSON-Austausch |

Später denkbar sind eine Live-Auswertung, weitere IP-Protokolle und zentrale Katalogverteilung.

## Nach RC1 r4

Upgrade, 500 zusätzliche Regeln und Code-Review sind im [Laborbericht](labor.md) und in der [Freigabeprüfung](release.md) dokumentiert. Offen bleiben die persönliche Sichtprüfung und der isolierte Hardwaretest.

Version 1.2 führt wiederverwendbare Netzwerkobjekte ein. Die [Architektur](architecture.md#netzwerkobjekte-in-12) beschreibt die Aktualisierung verknüpfter Regeln und den Umgang mit Änderungen in Traffic Rules.
