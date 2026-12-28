# Freigabekandidat 1.0 RC1

Die [Dienstbibliothek](services.md) umfasst jetzt 74 Dienste einschließlich 15 Routing-Einträgen.

Die APK-Version `1.0_rc1-r4` liegt zwischen `0.9-r1` und `1.0-r1`. Das Paket und die deutsche Übersetzung haben dieselbe Version. Der Freigabekandidat ist für das isolierte Labor bestimmt. Eine stabile 1.0 wurde nicht veröffentlicht.

## Kompatibilitätsmatrix

| Umgebung | LuCI und Standard-Firewall | Nachweis | Grenze |
|---|---|---|---|
| OpenWrt 25.12.7 x86-64, r33553-be3d18fc70 | 26.351.65177~4574ce5 | Installation und Entfernung beider APKs, Chrome auf Deutsch und Englisch, A1 bis A18 einschließlich Gastneustart bestanden | QEMU mit synthetischen Zonen |
| OpenWrt 25.12.7 mediatek/filogic, Cudy WR3000 V1 | 26.360.27089~eb5f9cd | ImageBuilder mit LuCI und beiden APKs, 154 Pakete, 28.434 Byte zusätzlich im SquashFS | Kein Start auf Hardware, keine RAM- oder Overlay-Messung |
| Andere OpenWrt-Versionen, Geräte, Browser und Themes | offen | Keine Abnahme | Keine Kompatibilitätszusage |

Beide Referenzprofile enthalten Kernel 6.12.122 mit jeweils eigener Ziel-ABI, firewall4 `2025.03.17~b6e51575-r2`, nftables-json `1.1.6-r2` und rpcd `2026.10.04~d99f703e-r1`. Die Erweiterung setzt LuCI und die UCI-Konfiguration von firewall4 voraus. Die Standard-App bleibt separat installiert. Das APK-Attribut `noarch` belegt allein keine Kompatibilität mit anderen LuCI-Versionen.

## Prüfumfang

| Prüfung | Ergebnis |
|---|---|
| Paket und Übersetzung | Lokaler SDK-Build, Signaturprüfung beider Testpakete und 222 kompilierte deutsche Texte |
| A1 bis A5 und A8 | Dienstwahl, Ports, DHCP-Rollen, IP-Familie und DNAT-Hinweis |
| A6 und A10 | Verdeckte Freigaben, deaktivierte Sperren, Redundanz und Reihenfolge in Traffic Rules |
| A7 | Externe Kette führt zu „Unklar“. Für HTTP stimmten NEW und ESTABLISHED mit den Zählern hinter dem INPUT-Filter überein |
| A9 und A11 | Abbruch, Vorlagenänderungen, Deinstallation und Konkurrenz zweier Sitzungen |
| A12 bis A18 | Persistenz, Fremdänderungen, Teilfehler, fehlende Metadaten und unabhängige Gruppen |
| Routing | Sechs Regeln als Gruppe angewendet, firewall4 und Reihenfolge in Traffic Rules geprüft, OSPFv2 ohne Ports simuliert |
| Upgrade und Größe | 0.8-r2 → 0.9-r1 → 1.0_rc1-r4, 500 zusätzliche Regeln, unveränderte Firewall und Gruppendatei, beide Sprachen |
| Zugriffsrechte | Lesekonto ohne schreibende Bedienelemente. Unveränderte ACLs für firewall und firewall_manager |

Der [Laborbericht](labor.md) beschreibt die Prüfungen und die [Größenmessung](wr3000.md) den Imagevergleich. Der [Jenkins-Build](jenkins.md) führt die Offline-Prüfungen und den Paketbau aus. Die QEMU-Abnahme und der ImageBuilder laufen separat.

## Herkunft und Freigabe

Die Erweiterung ist ein eigenes LuCI-Paket. Die Prüfung umfasst die versionierten Quellen, die JSON-Vorlagen und die vom Paket installierten Dateien. Der Build erzeugt den öffentlichen Katalog aus den freigegebenen Vorlagen. Die LuCI-Module einschließlich `validation.js` werden aus der vorhandenen LuCI-Installation geladen. Die SDK-, OpenWrt- und firewall4-Quellen, Jenkins, die Testimages und die privaten Laborschlüssel gehören nicht zum Paket. Hinweise zur Entstehung mit Vibecoding stehen in der README und in LuCI.

Der eigene Projektcode steht unter der [Apache License 2.0](../LICENSE). Ab Paketrevision r2 prüft der Build beide APKs auf die SPDX-Kennung `Apache-2.0`. Das Jenkins-Archiv enthält die Lizenzdatei. Testsignaturen sind ausschließlich für das Labor vorgesehen.

## Prüfung vor der Freigabe

Der Review von RC1 r4 umfasste die ACL-Datei, die UCI-Aufrufe in `session.js`, die Bestätigung in `staging.js`, den Vorlagenimport und die Textausgabe. Die ACLs beschränken sich auf `firewall` und `firewall_manager`. Sie gelten jeweils für die ganze Konfiguration. Wer Schreibrechte erhält, kann daher auch andere Regeln derselben Firewall ändern. Für reine Einsicht nur Leserechte vergeben.

Vor dem Vormerken prüft der Manager die Momentaufnahme erneut. Zwischen einzelnen Schreibvorgängen sind Änderungen durch eine zweite Sitzung weiterhin möglich. Nach einem Teilfehler unbedingt die vorgemerkten Änderungen in LuCI prüfen. Der Import begrenzt eigene Vorlagen auf 64 KiB und 64 Dienste. Namen, Optionen und Adressen werden als Text ausgegeben. Der Review und die automatisierten Tests ersetzen keine unabhängige Sicherheitsprüfung.

### Manuelle Abnahme im Labor

1. Die [lokale Vorschau](http://127.0.0.1:18092/cgi-bin/luci/admin/network/firewall-manager) in Deutsch und Englisch öffnen. Lesbarkeit, Tastaturbedienung und Tabellen auch bei schmalem Fenster prüfen.
2. In der Bibliothek HTTPS und QUIC wählen, nach `routing` filtern und die Auswahl kontrollieren. Für OSPFv3 eine separate IPv6-Vorschau ohne Ports prüfen.
3. In der Simulation einen Treffer und einen unklaren Fall prüfen. Nach Abbruch der Vorschau dürfen keine neuen Änderungen in LuCI stehen.
4. Nur auf einem isolierten WR3000 V1 mit passendem OpenWrt, serieller Rettungsmöglichkeit und gesicherter Ausgangskonfiguration Installation, Neustart, Speicherbedarf und Entfernung prüfen. Keine Produktivgeräte verwenden. Modell, Firmware, Browser, freie Ressourcen und Befunde protokollieren.

Die persönliche Sichtprüfung und der Hardwaretest stehen aus. Die bereitgestellten Testpakete gehören ausschließlich in eine isolierte Laborumgebung.
