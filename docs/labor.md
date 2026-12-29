# Lokales Entwicklungs- und Testlabor

Alle Befehle im Verzeichnis `firewall-manager/` ausführen. Die Skripte reservieren `.lab/` für das Labor und erzeugen dort auch Konfigurationen, Schlüssel, Downloads und Logs. Die vier Git-Arbeitsbäume dienen als Quellen. Das SDK und der optionale [WR3000-ImageBuilder](wr3000.md) liegen unter `.lab/`. Änderungen am Paket sind über den Link im lokalen Feed beim nächsten Build verfügbar.

## Einmalig auf Manjaro x86-64

Vorausgesetzt sind die benachbarten vollständigen Klone von OpenWrt und LuCI, Bash, Git, curl, pacman mit aktuellem Paketindex, bsdtar, GNU tar, zstd, OpenSSL, e2fsprogs, Python mit jsonschema, gettext, WebKitGTK 4.1 und Google Chrome. Der Rechner benötigt mehrere GiB freien Platz. Alle Schritte laufen als normaler Benutzer.

```bash
tools/lab-host
tools/lab-download
tools/lab-setup > .lab/setup.log 2>&1
```

- `lab-host` ermittelt die auf dem Entwicklungsrechner fehlenden Werkzeuge und Abhängigkeiten über pacman, prüft die SHA-256-Werte aus dem lokalen Paketindex und entpackt die Dateien unter `.lab/host`. Es gibt keine systemweite Paketinstallation. Die Werkzeugversionen stehen in `.lab/host.list`.
- `lab-download` lädt SDK, ext4-Image, Manifest und Feedliste aus dem [OpenWrt-Downloadverzeichnis](https://downloads.openwrt.org/releases/25.12.7/targets/x86/64/). Die Prüfsummen in `tools/lab.sha256` stammen aus der dort über HTTPS abgerufenen Prüfsummenliste.
- `lab-setup` prüft die Dateien erneut, entpackt das SDK und exportiert die in dessen `feeds.conf.default` genannten Revisionen über `git archive`. Es richtet die Feeds base, luci und fwmanager ein und schreibt die Laborkonfiguration neu. Nach Änderungen an Paketabhängigkeiten erneut ausführen. Der reduzierte Feedumfang kann Warnungen zu nicht eingerichteten Paketen auslösen. Keine Firmware aus dieser Konfiguration erstellen.

## Entwicklungszyklus

```bash
tools/lab-build > .lab/build.log 2>&1 && tools/lab-sign && tools/lab-test
```

Der erste Build lädt zusätzliche geprüfte Quellarchive über das SDK und baut Abhängigkeiten. Bei Fehlern das Ende des jeweiligen Logs prüfen. Das Buildziel ist ausschließlich `package/feeds/fwmanager/luci-app-firewall-manager/compile` nach gezieltem Clean. Der Testschlüssel in `.lab/keys/` bleibt lokal. Die beiden signierten APKs und der öffentliche Testschlüssel liegen in `.lab/packages/`. Nur für die Test-VM verwenden.

## Interaktive VM

```bash
tools/lab-vm
```

Nach dem Start die Konsole mit Enter aktivieren. LuCI ist unter [127.0.0.1:18081](http://127.0.0.1:18081/cgi-bin/luci/) erreichbar. Die frische VM hat kein gesetztes Root-Passwort. Nur auf einem vertrauenswürdigen Entwicklungsrechner starten. QEMU verwendet TCG, einen temporären Snapshot und ein eingeschränktes Benutzernetz mit genau einer lokalen Portweiterleitung. Keine Bridge, kein TAP und kein Zugriff auf produktive Netze. Der automatische Test verwendet einen eigenen Snapshot auf 127.0.0.1 Port 18082. Das Signierskript ersetzt das Paketabbild durch Umbenennen. Bereits gestartete Gäste behalten ihr bisheriges Abbild.

Für eine Vorschau mit bereits installierten Paketen nach `tools/lab-sign` den Befehl `tools/lab-test --preview` ausführen. Die VM ist nach der Bereitschaftsmeldung unter [Firewall Manager auf Port 18094](http://127.0.0.1:18094/cgi-bin/luci/admin/network/firewall-manager) erreichbar. Der Modus prüft die Firewall-Prüfsumme nach der Installation. Das serielle Protokoll liegt in `.lab/preview-18094-serial.log`. Im Vordergrund beendet Strg+C die VM. Bei Start als Benutzerdienst mit dem Namen `firewall-manager-preview-12` beendet `systemctl --user stop firewall-manager-preview-12` den Dienst.

Eine weitere Vorschau lässt sich mit einem freien lokalen Port starten, etwa mit `FM_PREVIEW_PORT=18095 tools/lab-test --preview`. Die Ports 18081, 18082 und 18084 sind für die Konsolen-VM und die automatische Abnahme reserviert. Das Protokoll enthält den gewählten Port im Dateinamen.

Für die manuelle Abnahme nach `lab-sign` ausschließlich in der seriellen VM-Konsole ausführen.

```sh
mount -o ro /dev/vdb /mnt
cp /mnt/test.pem.pub /etc/apk/keys/
sha256sum /etc/config/firewall
uci changes firewall
```

Dann die [manuelle Prüfliste](development.md#5-manuelle-vm-abnahme) mit den signierten APKs verwenden. Mit `poweroff` beenden. Alle Änderungen am Gast werden verworfen.

## Getestete Quellen am 26.12.2026

| Komponente | Stand |
|---|---|
| SDK und VM | OpenWrt 25.12.7 x86-64, GCC 14.3.0, musl |
| Basisfeed laut SDK | `9b2171e9c4934faed2e074f9075c26686b55b505` |
| LuCI laut SDK und feeds.buildinfo | `4574ce50db23612dffab7edd4ea2c3ac4bdc72c6` |
| firewall4 laut Basisfeed | `b6e5157527d361f99ad52eaa6da273cb0f2dfd59` |
| Testimage | `r33553-be3d18fc70`, Linux 6.12.122 |
| QEMU | 11.1.4, TCG, 384 MiB RAM |

Der Vergleich mit dem [Referenzklon](stand-0.1.md) zeigt unveränderte Menü- und ACL-Dateien bei Firewall und Watchcat. Unterschiede betreffen unter anderem die Maintainer, Firewall-Formulare und die neuere Unterstützung für kompilierte ucode-Templates in luci.mk. Die Startseite von 0.1 verwendet ausschließlich die gemeinsame JavaScript-View-Schnittstelle. Der Feedscanner sucht im Makefile nach `call BuildPackage`. Die dafür nötige Kommentarzeile wurde beim ersten Integrationstest ergänzt und in die Strukturprüfung aufgenommen.

## Automatisierte Abnahme

`tools/lab-test` führt zunächst Katalog-, Struktur-, JavaScriptCore- und Übersetzungsprüfungen aus. Für den Gast verwendet es die zuletzt signierten Pakete. Bei Änderungen deshalb immer zuerst neu bauen und signieren. Die serielle Ausgabe landet unter `.lab/test-serial.log`. Das Terminalprotokoll lässt sich unter Bash mit folgendem Befehl festhalten.

```bash
set -o pipefail
tools/lab-test 2>&1 | tee .lab/test.log
```

Der Ablauf startet einen frischen Snapshot. Die serielle Konsole bindet das Paketlaufwerk ein, kopiert den öffentlichen Testschlüssel und verdeckt die Online-Paketlisten durch ein temporäres Dateisystem. Chrome installiert beide APKs über System → Software mit dem lokalen Pfad unter `/mnt/`. Die Entfernung erfolgt über die Konsole. Das Hostwerkzeug akzeptiert nur beim Signieren die noch unsignierten lokalen SDK-Ausgaben als Eingabe. Anschließend prüft es jede fertige Signatur. Im Gast bleibt die Vertrauensprüfung aktiv. `apk --no-network` greift nur auf das eingehängte Paketlaufwerk und lokale Daten zu.

Chrome verwendet temporäre Profile. Der Test meldet sich am Standard-LuCI der VM an und prüft das Menü vor Installation, mit installierter App und nach Entfernung. Er prüft die Startseite in beiden Sprachen, die Standard-Firewallseite, Browserfehler und das Fehlen von Eingabefeldern auf der Startseite. Meldungen der Anmeldephase werden separat protokolliert. Der Test beendet QEMU auch bei einem Fehlschlag. Ab 0.2 vergleicht der Test die Abschnittskennungen der Zonen und Regeln in ihrer tatsächlichen Reihenfolge mit den Tabellen der Standard-Firewall.

Bei Änderungen an LuCI-Texten die Vorlage mit dem Scanner der SDK-Revision im Projektverzeichnis aktualisieren. Die deutsche Übersetzung wird im eigenständigen Projekt lokal gepflegt.

```bash
.lab/luci/build/i18n-scan.pl luci-app-firewall-manager > luci-app-firewall-manager/po/templates/firewall-manager.pot
```

## Version 0.1 vom 26.12.2026

Getestet wurde der lokale Arbeitsstand auf Basis von `027f2b2` mit der ergänzten Makefile-Kennung und dem Hinweis auf Vibecoding. Das SDK baute `luci-app-firewall-manager-0.1-r1.apk` und `luci-i18n-firewall-manager-de-26.360.50503~027f2b2.apk`. Beide lokalen Signaturprüfungen waren erfolgreich.

| Prüfung | Erwartung und Ergebnis |
|---|---|
| Offline | 4 Katalog- und 3 Strukturtests, JavaScriptCore und gettext bestanden |
| Vor Installation | Standardseite geladen, kein Manager-Eintrag |
| Installation | Beide signierten APKs über die VM-Konsole installiert |
| Browser | Menü vorhanden, englische und deutsche Startseite ohne erfasste JavaScript-Fehler, keine Eingabefelder oder Buttons in der View, Standardseite erreichbar |
| Entfernung | Beide Pakete entfernt, Manager-Eintrag verschwunden, Standardseite erreichbar |
| Firewall | Vor Installation, nach Installation, nach Seitenaufrufen und nach Entfernung dieselbe Prüfsumme, jeweils leere Ausgabe von `uci changes firewall` |

SHA-256 von `/etc/config/firewall` im frischen Gast war bei allen vier Messungen `7ec1d9cd5cf448cf26e1360b9fb23f59f60c40cd40a65da6a7d8a162b61af2c5`.

Beim Anmelden an der Standardseite meldete LuCI in allen drei Phasen `uci/get: -32002 Access denied`, bereits vor Installation und auch nach Entfernung. Die Ursache ist offen. Die nach der Anmeldung separat geladenen Testseiten liefen fehlerfrei. Beim ersten Testlauf wurde das Menü zu früh abgefragt. Der Test wartet jetzt getrennt auf die angemeldete Firewallansicht und das Bootstrap-Menü. Der abschließende Durchlauf endete mit Status 0.

Die ergänzende Prüfung für 0.1 über **System → Software** installierte die App und das deutsche Sprachpaket aus `/mnt/`. Beide Seitenprüfungen, die Entfernung und der Firewallvergleich waren erfolgreich. Die APK-Pfade werden über `printf` ermittelt, damit die serielle Konsole keine Farbcodes in die Dateinamen einfügt.

## Version 0.2 vom 26.12.2026

Der SDK-Build nutzt dieselben oben genannten Revisionen wie 0.1. Die UCI-Lesefunktionen im eingebundenen Feed stimmen mit dem Referenzklon überein. Abweichungen in `uci.js` betreffen das Speichern und Anwenden. Die App verwendet nur `load`, `sections` und `changes`. Die neue ACL ergänzt die Lesefreigabe für `firewall`. Die allgemeinen ubus-Lesemethoden stellt luci-base bereit. Die Ansicht zeigt einen Hinweis, wenn die Konfiguration nicht geladen werden kann.

Der JavaScriptCore-Test verwendet synthetische Abschnitte für deaktivierte Regeln, unbekannte Optionen, UCI-Listen, nicht gesetzte Zonen und vorgemerkte Änderungen. Er prüft die unveränderte Eingabe und verhindert, dass UCI-Text als HTML an die LuCI-DOM-Funktion übergeben wird. Der Strukturtest kontrolliert den exakten ACL-Umfang. Die VM verwendet die unveränderte Standardkonfiguration. Ein gesondertes eingeschränktes Benutzerkonto ist in dieser Prüfung nicht eingerichtet.

Seit 0.2 tragen App und Sprachpaket dieselbe Versionsnummer. Das Signierskript wählt die beiden passenden APKs anhand von `PKG_VERSION` und `PKG_RELEASE` aus. Die Tests verwenden stets einen frischen Snapshot. Ein direktes Upgrade vom früheren, nach Datum versionierten Testsprachpaket ist damit nicht geprüft.

| Test mit OpenWrt 25.12.7 x86-64 | Ergebnis |
|---|---|
| SDK und Signaturen | `luci-app-firewall-manager-0.2-r1.apk` und `luci-i18n-firewall-manager-de-0.2-r1.apk` gebaut, Signaturen geprüft und über System → Software installiert |
| Offline | 4 Katalogtests, 3 Strukturtests, JavaScriptCore einschließlich Ladefehlern und Übersetzungsprüfungen bestanden |
| Vergleich mit Standard-LuCI | 2 Zonen und 9 Regeln mit identischen Abschnittskennungen in derselben Reihenfolge, alle 9 Regelnamen identisch |
| Bedienung | LAN → WAN vorhanden, Details mit Enter geöffnet, deutsche und englische Ansicht geladen, keine Formularaktionen |
| Entfernung und Zustand | Nach der Entfernung nur der eigene Menüeintrag verschwunden. Standard-Firewall erreichbar. Alle vier Messungen ergaben die oben genannte SHA-256-Prüfsumme und leere Ausgabe von `uci changes firewall`. |

Der letzte Durchlauf von `tools/lab-test` endete mit Status 0. Die Meldung zu `uci/get` während der Anmeldung aus dem 0.1-Test trat wieder auf. Die separat geprüften Seiten nach der Anmeldung meldeten keine JavaScript-Fehler.


## Version 0.3 vom 26.12.2026

Beide Stände 0.3-r1 (Bibliothek) und 0.3-r2 (zusätzlich Regelvorschau) wurden im oben genannten SDK gebaut, lokal signiert und jeweils in einem frischen x86-64-Snapshot über System → Software installiert. Beide Durchläufe endeten mit Status 0.

- Standard-LuCI und Manager zeigten zwei Zonen und neun Verkehrsregeln in gleicher Reihenfolge.
- Chrome prüfte beide Sprachen, die leere Anfangsauswahl, kombinierte Suchbegriffe, eine Suche ohne Treffer, Beibehalten und Aufheben der Auswahl.
- In r2 prüfte Chrome zusätzlich HTTPS für LAN → WAN mit Ziel 192.0.2.10, das Verwerfen des Entwurfs bei Eingabe einer IPv6-Adresse für IPv4 und den Hinweis zur Portweiterleitung.
- Die Firewall-Prüfsumme blieb vor der Installation, nach der Installation, nach den Seitenaufrufen und nach der Entfernung bei `7ec1d9cd5cf448cf26e1360b9fb23f59f60c40cd40a65da6a7d8a162b61af2c5`. Die Konsole meldete keine offenen Firewalländerungen. Die bekannte Meldung zu `uci/get` während der Anmeldung trat auch ohne App auf. Auf den geprüften Seiten nach der Anmeldung gab es keine JavaScript-Fehler.

Offline sind unter anderem die Entwürfe für HTTPS, SMTP und IMAPS, DHCP-Rollen, die Richtungen INPUT, OUTPUT und FORWARD, Namenskollisionen, IPv6 und ungültige Auswahlen geprüft. Die folgende Abnahme erweitert diese Prüfungen um Speichern, Gruppen und Teilfehler.

## Abnahme von 0.4-r1

Nach dem SDK-Build und `tools/lab-sign` den vollständigen Durchlauf mit `tools/lab-test --groups` starten. Ohne diesen Schalter beschränkt sich der VM-Test auf Installation, Bestandsvergleich, Vorschau und Deinstallation. Der frühere 0.3-Test mit einem separat geladenen Prototyp und einer Zusatz-ACL ist ersetzt. Die VM verwendet jetzt den installierten Code und die im APK enthaltenen Rechte.

Der Schalter `--groups` ist für den isolierten QEMU-Snapshot bestimmt. Der Test legt darin die synthetischen Zonen dmz und iot an. Er bestätigt die gemeinsame Übernahme der Zonen und der ersten Webgruppe in der Standardansicht von LuCI. Seit 0.7 leitet der Test zusätzlich aus der HTTP-Regel eine Vorlage ab, exportiert sie, prüft ungültige und gültige Importe und bestätigt nach einem Abbruch das Speichern. Dabei vergleicht er die Firewall-Prüfsumme vor und nach dem Anwenden der Vorlage. Anschließend führt er `fw4 check` aus und startet den Gast innerhalb desselben temporären Snapshots neu. Beim Beenden verwirft QEMU den Snapshot. Die Testsitzungen nach dem Neustart dürfen die gespeicherte Firewall nicht mehr ändern.

Chrome verwendet separate Profile für parallele Sitzungen und die verschiedenen Gruppentests. Die Testaufrufe prüfen den lokalen Port und einen über die serielle Konsole bereitgestellten Marker. Die Tests kombinieren Klicks in der App mit LuCI-UCI-Aufrufen im Browser für externe Änderungen. Unter „Traffic Rules“ prüft der Test die tatsächlich gerenderten Zeilen. Umbenennen, Verschieben, Deaktivieren und Klonen erfolgen über das UCI-Modul dieser Seite. Der Teilfehler wird vor dem zweiten Aufruf absichtlich ausgelöst.

Die Testumgebung verwendet OpenWrt 25.12.7 x86-64, den oben genannten SDK-Feed und Chrome 159.0.8154.112. Im Referenzklon `49ec4ab98e` unterscheiden sich unter anderem die Behandlung kombinierter Lösch- und Anlagevorgänge in `uci.save()` sowie `uci.apply()`. Der Manager verwendet die einzelnen Methoden des eingebundenen Feeds und die systemweite LuCI-Änderungsansicht.

### Prüfumfang

| Fall | Kontrolle |
|---|---|
| A1–A4 | Einzeln ausgewählte Web- und Maildienste, beide DHCP-Rollen, genaue UCI-Protokolle, Quell- und Zielports, erlaubte Endpunkte und Zahl der Zuordnungen. Bei der DHCP-Antwort muss die Vorschau auf die vorhandene Allow-DHCP-Renew hinweisen. |
| A5, A8 | Portweiterleitungshinweis ohne INPUT-Entwurf, Ablehnung unpassender Familie und leerer Auswahl |
| A9 | Abbruch vor dem Vormerken, geänderte öffentliche Vorlage nach Neustart und Deinstallation bei bereits vorhandenen Regeln |
| A11 | Zweites Browserprofil hält eine Vorschau offen, während das erste die Webgruppe anwendet. Der Bestätigungsversuch der älteren Vorschau muss ohne Vormerkung enden. |
| A12 | Drei Regeln mit TCP 80, TCP 443 und UDP 443, eine Gruppe, unveränderte Zahl allgemeiner Weiterleitungen, Abgleich nach Neustart |
| A13–A14 | Aktueller Name, Position, Aktivierung, unzugeordnete Kopie, geändertes Ziel, sichtbare Lücke und gesperrte Sammelaktionen |
| A15 | Fremde Regel mit zusätzlicher Option zwischen den Mitgliedern. Vollständiger Vergleich vor und nach Deaktivieren sowie Auflösen |
| A16 | Zwischenzeitliche Änderung an den Metadaten, danach simulierter Teilfehler und Prüfung der tatsächlichen Vormerkungen |
| A17 | Zwei unabhängige Gruppen, fehlende Metadaten und gesondertes Lesekonto |
| A18 | QUIC herauslösen, übrige Mitglieder löschen und alle erhaltenen Abschnitte vergleichen |

Die VM prüft die gespeicherte Konfiguration und die LuCI-Interaktion. Der Test erzeugt keinen externen Datenverkehr zur Prüfung der Paketfilterwirkung. Die statische Prüfung für A6 und A10 folgt in 0.8. Die Simulation aus A7 gehört zu 0.9.

### Ergebnis vom 26.12.2026

Der vollständige Lauf mit den signierten APKs 0.4-r1 endete mit Status 0. Alle oben aufgeführten Fälle sowie die gemeinsame Änderung der Aktion auf REJECT für zwei von drei Mitgliedern wurden bestanden. Die eingeschränkte Anmeldung hatte nur Leserechte. Bei fehlender Gruppendatei blieben alle zwölf Einzelregeln sichtbar. Die bekannte Meldung zu `uci/get` während der Anmeldung trat auch ohne Installation auf. Die separat geprüften App-Seiten meldeten keine JavaScript-Fehler.

Die SHA-256-Prüfsumme von `/etc/config/firewall` war vor der Installation, nach der Installation und nach dem reinen Seitenaufruf unverändert. Nach dem bestätigten Anwenden und Neustart ergab sie `7eb184a64c13e3c23e1fdba44892dbb8b1d91ae607c63f2d7e6638ada86ceff7`. Dieser Wert blieb bei Vorlagenwechsel, weiteren Sitzungstests und Deinstallation erhalten. Wegen der zufälligen Abschnittskennungen ist bei einem neuen Durchlauf ein anderer Wert nach dem Anwenden zu erwarten.

## Zonenmatrix 0.5-r1 vom 26.12.2026

Die Testumgebung entspricht der Abnahme von 0.4. `tools/lab-test --offline` prüft zusätzlich 31 Pfade in `tests/test_matrix.js`. Die Fälle umfassen unter anderem unterschiedliche globale und lokale Richtlinien, Weiterleitungen, Regeln mit Stern, deaktivierte Abschnitte, globale OUTPUT-Regeln, Familienbeschränkungen, unklare Aktionen, externe Einbindungen und Adressübersetzungen. Die Tests prüfen außerdem die ursprüngliche Regelnummer und unveränderte Eingabedaten.

Chrome prüft mit `tools/lab-test` für die zwei Standardzonen und den Router alle acht auswählbaren Zellen auf Deutsch und Englisch. Der Test wechselt für jede Zelle in den Assistenten und prüft Richtung, Quell- und Zielzone, beibehaltene HTTPS-Auswahl und das Verwerfen alter Entwurfswerte. Die WAN-Eingangsregeln müssen die DHCP-Erneuerung enthalten, LAN → WAN muss die allgemeine Weiterleitung zeigen. Die Diagonale muss den Hinweis auf Layer 2 enthalten.

Die deutsche Ansicht wurde bei 1.050 und 375 Pixeln Breite in Chrome geprüft. Auf dem schmalen Bildschirm bleibt die Dokumentbreite bei 375 Pixeln. Matrix und Detailtabelle haben jeweils einen eigenen horizontalen Scrollbereich.

Die erste Ausführung der erweiterten Abnahme endete nach den beiden Sprachtests vor dem Gastneustart mit Signal 15. Die Ursache ist ungeklärt. Der erneute Lauf in einem separaten Benutzerdienst verwendete einen frischen QEMU-Snapshot. Nach dem bestätigten Anwenden und Neustart klassifizierte die Matrix LAN → DMZ als eingeschränkt. Sie zeigte genau HTTP, HTTPS und QUIC mit denselben Kennungen und in derselben Reihenfolge wie die Standardansicht. Eine zusätzliche allgemeine Weiterleitung gab es nicht.

Die Wiederholung von `tools/lab-test --groups` endete mit „VM-Abnahme bestanden“. Einschließlich der Gruppentests, der Anmeldung mit Leserechten und der fehlenden Metadaten bestanden alle Prüfungen. Die Firewall-Prüfsumme nach dem Neustart blieb bis einschließlich Deinstallation gleich. Der [WR3000-Build](wr3000.md) enthält 154 Pakete.

## Abnahme 0.6-r1 vom 26.12.2026

SDK-Build, Signaturprüfung und `tools/lab-test` waren erfolgreich. Chrome prüfte die Grafik und die Bildunterschrift für INPUT, OUTPUT und FORWARD mit jeweils ACCEPT, DROP und REJECT auf Deutsch und Englisch. Die Quelle und das Ziel, Richtung, Protokoll, IP-Familie und Aktion stimmten überein. Für einen HTTPS-Entwurf wurden zusätzlich die horizontale Darstellung bei 910 Pixeln und die vertikale Darstellung bei 375 Pixeln geprüft. Die Offline-Tests umfassen auch die getrennten DHCP-Ports und IPv6.

Beim lesenden Test blieb die Firewall-Prüfsumme bis zur Deinstallation unverändert. Die anschließende erweiterte Abnahme mit `tools/lab-test --groups` bestand einschließlich Anwenden, Gastneustart, Lesekonto und Deinstallation. Nach dem Neustart blieb die SHA-256-Prüfsumme der Firewall bis zur Entfernung der Pakete gleich. Der [WR3000-Vergleich](wr3000.md) zeigte 696 Byte mehr im SquashFS als bei 0.5.

## Abnahme 0.7-r1 vom 27.12.2026

Der SDK-Build für OpenWrt 25.12.7 x86-64 und die Signaturprüfung beider APKs waren erfolgreich. Die Testumgebung entspricht 0.6. Die [Größenprüfung für das WR3000-Profil](wr3000.md) ergab 73.791 Byte installiert und 23.578 Byte zusätzlich im SquashFS. Bei der deutschen Vorschau auf Port 18087 prüfte Chrome den Reiter „Eigene Vorlagen“ bei 1.000 und 375 Pixeln Breite. In beiden Fällen passte der Inhalt in den Reiter.

Die Offline-Tests in `tests/test_templates.js` prüfen das Ableiten ohne private Regeldaten, die UTF-8-Dateigröße bis 64 KiB, bis zu 64 Dienste, den Portbereich, ungültige Felder, Kennungskollisionen, die Version und den Schutz fremder Metadaten.

Beim ersten Durchlauf von `tools/lab-test --groups` folgte der Vorlagentest nach dem Neustart mit der Webgruppe. Chrome leitete aus HTTP einen Dienst ab, las den JSON-Export im Browser und importierte ihn wieder. Eine zusätzliche Zieladresse wurde abgewiesen. Ein Abbruch ließ die Sitzung unverändert. Nach dem Anwenden erschien der Vorlagenname mit HTML-Zeichen als Text. Ein Update bei gleicher Version wurde abgewiesen. Mit erhöhter Version zeigte der neue Entwurf Port 8080. Vormerken von Änderung und Löschung ließ bestehende Regeln und Gruppenzuordnungen unverändert. Die Prüfsumme von `/etc/config/firewall` blieb vom Neustart bis zur Deinstallation identisch. Der Durchlauf endete mit „VM-Abnahme bestanden“.

Der zweite vollständige Durchlauf speicherte die Vorlage vor dem Gastneustart. Die Firewall-Prüfsumme blieb beim Anwenden der Vorlage unverändert. Nach dem Neustart waren die Vorlage und die Webgruppe vorhanden. Auflösen und Löschen der Gruppe ließen die Vorlage in den jeweiligen Testsitzungen bestehen. Das Lesekonto hatte keine Schaltflächen zum Speichern oder Löschen von Vorlagen. Chrome merkte aus der eigenen Vorlage eine einzelne TCP-Regel für Port 80 vor. Das Ändern der Vorlage auf Port 8080 und ihr anschließendes Löschen ließen die Kopie auf Port 80 und alle übrigen Regeln unverändert. Der zweite Durchlauf bestand einschließlich Deinstallation.

## Regelanalyse 0.8 vom 27.12.2026

Ausgangspunkt war der Arbeitsbaum mit 0.7 auf Basis von `16210a6`. Referenzklone OpenWrt `1e7005674e`, LuCI `28ad5ea43a` und firewall4 `59a9db8`. Für den SDK-Feed gelten weiterhin LuCI `4574ce50db` und firewall4 `b6e5157527`. Die Unterschiede in `validation.js` betreffen die verwendeten Funktionen `parseIPv4` und `parseIPv6` nicht. Die beiden firewall4-Stände stimmen bei der Auswahl der Filterketten, der Position der globalen Filterregeln, der TCP/UDP-Voreinstellung und dem Format von Portbereichen überein.

Bei der ersten Sichtprüfung von 0.8-r1 zeigte der Manager einen falschen Hinweis für IGMP und UDP an. 0.8-r2 schließt reine Fremdprotokolle aus dem TCP/UDP-Vergleich aus. Der Browsertest prüft die Standardregel Allow-IGMP in beiden Sprachen. Die Offline-Abnahme umfasst 58 Fälle in `tests/test_conflicts.js` und zusätzliche Entwurfstests in `tests/test_preview.js`. Dazu gehören deaktivierte und globale Regeln, IPv4/IPv6, CIDR, Portlisten und Bereiche, unterschiedliche Aktionen, ungeklärte Bedingungen und doppelte Dienste in derselben Auswahl.

Für A6 und A10 legt `tools/lab-test --groups` nur in der LuCI-Testsitzung eine Sperre von IoT nach DMZ für TCP 400 bis 500 und das Zielnetz 192.168.40.0/24 an. Der Assistent plant HTTPS für 192.168.40.10. Danach kommt die passende Freigabe zur Sitzung hinzu. Die Prüfung erwartet in beiden Sprachen einen Verweis auf die Sperre. Nach Deaktivierung muss die Analyse die Sperre als übersprungen kennzeichnen und eine weitere identische Freigabe als redundant melden. Vor und nach der Analyse werden Sitzung und Regelreihenfolge geprüft. Die synthetische Sperre und die Freigabe werden nicht angewendet.

Beide Durchläufe von `tools/lab-test --groups` für 0.8-r1 und 0.8-r2 endeten mit „VM-Abnahme bestanden“. Für 0.8-r2 waren SDK-Build, Signaturprüfung, Installation über LuCI, Sprachtests, A6 und A10, Abgleich mit Traffic Rules, Gastneustart, Vorlagen- und Gruppentests, Lesekonto und Deinstallation erfolgreich. Die Firewall-Prüfsumme nach dem Neustart blieb bis einschließlich Deinstallation unverändert. Die vor der Anmeldung protokollierte Ablehnung eines UCI-Lesezugriffs tritt auch bei der Standardansicht auf. Die angemeldeten Ansichten bestanden die Browserprüfung.

In der separaten Vorschau auf Port 18088 passte die deutsche Regelanalyse bei 1.000 und 375 Pixeln in den verfügbaren Platz. Beim unveränderten Standardbestand erschien kein Konflikthinweis. Für eine DHCPv4-Antwort vom WAN zum Router mit Rolle Client, IPv4 und ACCEPT zeigte die Vorschau eine redundante Freigabe mit Verweis auf „#1 · Allow-DHCP-Renew“. Es wurde keine Regel gespeichert. Der [WR3000-Vergleich](wr3000.md) ergab 26.506 Byte Mehrbedarf im SquashFS.

## Paketsimulation 0.9-r1 vom 27.12.2026

Ausgangspunkt ist Commit `92ce770`. Die Referenzklone, der SDK-Feed und die Firmware entsprechen 0.8. Die lokale Abnahme mit `tools/lab-test --offline` enthält 39 zusätzliche Fälle für die Simulation. Sie prüfen unter anderem die drei Richtungen, IPv4 und IPv6, Zonenrichtlinien, globale Regeln und Weiterleitungen, deaktivierte Regeln, unbekannte Bedingungen, ESTABLISHED und A7. Der SDK-Build und beide Signaturprüfungen waren erfolgreich. Der [WR3000-Vergleich](wr3000.md) ergab 28.414 Byte Mehrbedarf im SquashFS.

Der erweiterte Test `tools/lab-test --groups` misst nach dem Gastneustart den Eingang einer HTTP-Verbindung auf dem isolierten QEMU-Port 18082. Die serielle Testkonsole richtet dafür vorübergehend die Tabelle `inet fm_lab` mit einem INPUT-Hook der Priorität 10 hinter dem fw4-Filter ein. Die beiden Zähler für TCP-Zielport 80 enthalten keine eigenen Filterentscheidungen. Die Testverbindung wird über Loopback aufgebaut. Die Adressen und Ports stammen aus der Socket-Tabelle des Gasts. Der Test entfernt die Zählertabelle im Aufräumschritt vor dem Aufruf der Simulation.

Der Test vergleicht dieselben Endpunkte in der deutschen und englischen Ansicht. Separat prüft er eine ausschließlich vorgemerkte Sperre für LAN → DMZ auf Port 8443, die bestehende HTTPS-Freigabe auf Port 443 und eine ausschließlich vorgemerkte externe Einbindung. Die Prüfung kontrolliert, dass die Simulation den Sitzungsstand nicht verändert. Diese zusätzlichen Fälle testen die Modellentscheidungen ohne entsprechenden externen Datenverkehr.

Die separate Vorschau unter Port 18089 wurde auf Deutsch mit 1.000 und 375 Pixeln Bildschirmbreite geprüft. Die Simulation blieb innerhalb der verfügbaren Breite. Beim Wechsel des Zielports löschte sie den bisherigen Befund. Für WAN → Router über IPv4 und UDP, Quellport 67, ergaben sich bei Zielport 68 zwei ACCEPT-Entscheidungen. Bei Zielport 69 waren es REJECT für NEW und ACCEPT für ESTABLISHED. Dies war ein Test der Darstellung und Modelllogik ohne Versand von DHCP-Paketen.

Die Messung hinter dem INPUT-Filter zählte im Testlauf ein NEW-Paket und sieben ESTABLISHED-Pakete für TCP-Zielport 80. Die Simulation des beobachteten HTTP-Datenstroms ergab in beiden Sprachen ACCEPT für beide Zustände. Die Paketanzahl hängt vom Ablauf der Verbindung ab. Der Test verlangt mindestens einen Treffer pro Zustand. Bei der vorgemerkten Sperre auf TCP 8443 ergaben sich DROP und ACCEPT, bei der HTTPS-Freigabe zweimal ACCEPT. A7 meldete sowohl über das Kontrollkästchen als auch über die vorgemerkte UCI-Einbindung zweimal „Unklar“ mit Begründung.

Der vollständige Durchlauf von `tools/lab-test --groups` endete mit „VM-Abnahme bestanden“. Beide Sprachen, Gruppen, Vorlagen, Konfliktanalyse, Lesekonto und Deinstallation bestanden die Regressionstests. Die Prüfsumme von `/etc/config/firewall` blieb zwischen Gastneustart und Deinstallation unverändert.

## Freigabekandidat 1.0 RC1 vom 27. und 28.12.2026

Arbeitsstand auf Basis von `92ce770`, einschließlich der lokalen Änderungen für 0.9 und RC1. Die Referenzklone standen auf OpenWrt `1e7005674e`, LuCI `28ad5ea43a` und firewall4 `59a9db8`. Das SDK baut mit den festgelegten Feedständen der [Jenkins-Anleitung](jenkins.md). Die [Kompatibilitätsmatrix](release.md) ordnet die Ergebnisse den getesteten Versionen zu.

Am 27.12. liefen `tools/lab-build`, `tools/lab-sign`, `tools/lab-test --groups` und `tools/lab-wr3000` für `1.0_rc1-r1` erfolgreich. Im VM-Test wurden A1 bis A18 einschließlich beider Sprachen, Lesekonto, Abgleich mit Traffic Rules und Deinstallation geprüft. Die INPUT-Zähler meldeten ein NEW-Paket und sieben ESTABLISHED-Pakete. Die SHA-256-Prüfsumme der Firewall nach dem Gastneustart und nach der Deinstallation war jeweils `92895be82397f662998afed3882a5498375bf017fe2e60cb713a942e3303e0ee`. Beide APKs enthalten als Herkunft `luci-app-firewall-manager` und die Projektadresse auf GitHub. Die Metadatenprüfung in `tools/size_report.py` lehnt abweichende Namen, Versionen, Ursprünge oder URLs ab.

Am 28.12. bestand der aktuelle Arbeitsbaum erneut `tools/lab-test --offline`. Der Test kompiliert die deutschen Texte mit gettext und prüft Version, Anzahl und Platzhalter. 208 Texte sind übersetzt. In der separaten Vorschau auf Port 18090 zeigte Chrome die Version 1.0 RC1 und alle sieben Reiter. Auf Deutsch und Englisch wurden alle Reiter bei 1.050 und 375 Pixeln Fensterbreite geöffnet. Die Dokumentbreite betrug jeweils 1.035 und 375 Pixel. In den angemeldeten Ansichten traten keine erfassten JavaScript-Fehler auf.

### Korrekturen am 28.12.2026

Nach der Lizenzwahl wurde ab r2 Apache-2.0 in beide Pakete übernommen. Bei der Kontrolle des Inhalts fiel auf, dass der SDK-Minimierer einen regulären Ausdruck direkt nach einem JavaScript-Pfeil in `preview.js` falsch verarbeitete. Der SDK-Build endete trotzdem erfolgreich und ließ neben der vollständigen Quelldatei eine unvollständige `preview.js.o` im Paket. Die VM konnte deshalb die vollständige JavaScript-Datei laden, obwohl der Minimierungsschritt fehlschlug. Die noch laufenden r2-Tests in QEMU und Jenkins wurden zugunsten von r3 beendet.

Seit r3 wird der Ausdruck für DHCP-Vorlagen einmal unter einem eigenen Namen definiert. Alle JavaScript-Dateien bestanden die Einzelprüfung mit dem SDK-Werkzeug `jsmin`. Die Prüfung der APK-Metadaten lehnt jetzt auch Dateien mit der Endung `.o` und fehlende oder falsche Lizenzkennungen ab. Beide signierten Pakete tragen Version `1.0_rc1-r3`, Lizenz `Apache-2.0` und die Projektadresse. Die App enthält nur noch die minimierte `preview.js`. Die Gesamtgröße sank um 8.155 Byte auf 79.903 Byte.

Der erste Vergleich mit der WR3000-Referenz vom 27.12. scheiterte am geänderten LuCI-Paketstand. Die ursprüngliche Referenz wurde gesichert. Für r3 erfolgte der Neuaufbau mit `tools/lab-wr3000 --refresh`. Der Vergleich der Referenzstände in LuCI von `4574ce50db` bis `eb5f9cd597` ergab keine Änderungen an `luci.mk`, den geprüften Basisdateien für UCI, UI, Validierung, Formulare, RPC und LuCI sowie der Standardansicht `firewall/rules.js`.

Die r3-Vorschau lief parallel zur ersten RC1-Vorschau unter [Port 18091](http://127.0.0.1:18091/cgi-bin/luci/admin/network/firewall-manager). Für einen eigenen Start mit `FM_PREVIEW_PORT=18091 tools/lab-test --preview` muss dieser Port frei sein. Der zugehörige lokale Benutzerdienst heißt `firewall-manager-preview-10r3`. In Chrome bestanden alle 28 Kombinationen aus sieben Reitern, zwei Sprachen und den Fensterbreiten 375 und 1.050 Pixel. Der Test prüfte Menü, Versionsanzeige, Dokumentbreite und Fehler in den angemeldeten Ansichten.

Die eigenständige Prüfung mit dem APK-Werkzeug aus dem SDK bestätigt die Sortierung `0.9-r1` vor `1.0_rc1-r3` vor `1.0-r1`. Maßgeblich für den Größenvergleich ist die [erneuerte Referenz](wr3000.md) mit 152 gemeinsamen Paketen. Das Image mit den beiden zusätzlichen Paketen benötigte 26.802 Byte mehr im SquashFS.

### Jenkins-Abnahme

Die beiden unterbrochenen Versuche vom 27.12. wurden nicht als Nachweis gewertet. Am 28.12. liefen der erste vollständige r1-Job und der abschließende r3-Job erfolgreich. Für den maßgeblichen Lauf startete `tools/jenkins-local --snapshot` Jenkins Core 2.594 unter OpenJDK 21 in einem neuen Arbeitsbereich mit privatem Unix-Socket. Getestet wurde der Freestyle-Job mit `tools/ci-build`. Die deklarative Pipeline mit SCM-Checkout im Jenkinsfile wurde nicht ausgeführt.

Der r3-Lauf protokollierte `snapshot-based-on-92ce770b7e6d2b29921ea68a72cf1f56e845b769` und endete nach Archivierung mit `SUCCESS`. Alle Einträge aus `SHA256SUMS` und `sources.sha256` stimmten mit Archiv und Arbeitsbaum überein. Die Lizenzdatei entsprach dem Projektstamm. Das SDK bestätigte die Testsignaturen beider archivierten APKs mit dem absoluten Schlüsselpfad. Die Namen und Dateihashes der enthaltenen Dateien stimmten mit dem separaten Laborbuild überein. Beide Arbeitsbereiche erzeugten eigene Testschlüssel.

### Abschluss der Regression für 1.0_rc1-r3

Der vollständige Lauf `tools/lab-test --groups` am 28.12.2026 endete mit „VM-Abnahme bestanden“. A1 bis A18, beide Sprachen, das Lesekonto, Sitzungsänderungen, Gastneustart und Deinstallation waren erfolgreich. Die INPUT-Messung ergab ein NEW-Paket und sieben ESTABLISHED-Pakete. Die SHA-256-Prüfsumme von `/etc/config/firewall` nach dem Neustart und nach der Entfernung der Pakete lautete jeweils `7807ac8d133cb1430ab8edc0c7888eec2512bfc21f4833701544a84c3c40ed9e`.

Das lokale Testarchiv `.lab/releases/luci-app-firewall-manager-1.0_rc1-r3-lab.tar.gz` enthält die Jenkins-Artefakte. SHA-256 dieses Archivs ist `866a48a44479c6af5d85971b3198269e892a4f7840806c885af94bd2a40cddf2`. Nach erneutem Entpacken bestätigten die Prüfungen die Dateilisten, Quellprüfsummen, beide APK-Signaturen und Paketmetadaten. Das Archiv bleibt lokal und wird nicht versioniert.

### Erweiterte Dienstbibliothek in 1.0_rc1-r4 am 28.12.2026

Der Katalog wächst von 21 auf 74 Dienste in 31 Vorlagen. Die [Dienstübersicht](services.md) beschreibt die 38 zusätzlichen Anwendungsdienste und 15 Routing-Einträge. Die Offline-Prüfung erzeugte für jeden öffentlichen Dienst einen UCI-Entwurf. Sie umfasste außerdem 62 Fälle zur Regelanalyse und 43 zur Paketsimulation. Die lokale Vorschau auf [Port 18092](http://127.0.0.1:18092/cgi-bin/luci/admin/network/firewall-manager) lieferte in Chrome auf Deutsch und Englisch je 15 Treffer für `routing`. Für OSPFv3 mit IPv6 und Quelle `fe80::a` enthielt der Entwurf `option proto '89'` ohne Ports.

Die signierten SDK-Pakete belegen installiert insgesamt 90.481 Byte. Der [WR3000-Imagevergleich](wr3000.md) ergab gegenüber r3 einen Zuwachs von 1.632 Byte im SquashFS. Die Abnahme verwendet ausschließlich isolierte QEMU-Gäste und prüft keine Routing-Nachbarschaft mit einem echten Peer.

Die ersten beiden r4-Durchläufe brachen nach dem Neustart bei der HTTP-Messung für A7 ab. Die Weiterleitung von QEMU hatte die Hostverbindung angenommen, aber die Gasttabellen zeigten keine aufgebaute Verbindung zu TCP 80. Auch das erneute Auslesen über zehn Sekunden genügte im zweiten Versuch nicht. Daher prüft `tools/lab_groups.py` zuerst per HTTP den sitzungsspezifischen Marker der Test-VM. Bei Verbindungsfehlern wiederholt der Test die Anfrage für bis zu 90 Sekunden. Erst danach legt er die Zähler an und öffnet die Messverbindung. Mehrdeutige Treffer und falsche Marker bleiben Fehler. Die ersten beiden Jenkins-Läufe bestanden mit früheren Ständen der Testdatei.

Der dritte lokale Jenkins-Lauf mit `tools/jenkins-local --snapshot` endete mit SUCCESS. Der Freestyle-Job führte `tools/ci-build` aus. Die deklarative Pipeline im Jenkinsfile wurde dabei nicht ausgeführt. Die Prüfsummen von Quellen und Artefakten sowie beide APK-Signaturen stimmten. Der Vergleich mit den separat gebauten SDK-Paketen ergab gleiche Dateihashes und Paketangaben. Das lokale Archiv `.lab/releases/luci-app-firewall-manager-1.0_rc1-r4-lab.tar.gz` hat SHA-256 `b2c6d22bb15f2531c940299b43f7ba0718259d4cc1bf82d551238cff9073657c`.

Der dritte Durchlauf von `tools/lab-test --groups` endete mit „VM-Abnahme bestanden“. Bei A7 zählte die VM ein NEW-Paket und acht ESTABLISHED-Pakete. Nach Neustart sowie nach Vorlagenwechsel und Sitzungstests war die SHA-256 der Firewall identisch (`4cd00510…7dc8f8c6`). Anschließend wurde in der Test-VM eine Gruppe aus BGP, RIP, OSPFv2, EIGRP, PIM und VRRP für INPUT aus LAN von 192.0.2.10 mit DROP angewendet. Nur BGP und RIP erhielten Zielports. `fw4 check`, der Abgleich mit `fw4 print`, die OSPF-Simulation mit Ziel 224.0.0.5 und die Reihenfolge aller sechs Einträge in „Traffic Rules“ bestanden. Die neue Prüfsumme (`a41bf95c…953daed1`) blieb beim Entfernen beider Pakete erhalten.

### Upgrade und großer Regelbestand am 28.12.2026

Für den damaligen Lauf benötigte `tools/lab-test --upgrade` die lokal signierten App- und Sprachpakete für `0.8-r2`, `0.9-r1` und `1.0_rc1-r4` sowie den passenden öffentlichen Testschlüssel in `.lab/packages/`. Die alten Pakete sind keine Bestandteile des Checkouts. Die Prüfung verwendet wie die Gruppenabnahme Port 18082 und darf nicht gleichzeitig mit ihr laufen. Das Skript prüft die sechs Signaturen, erstellt ein temporäres Laufwerk und startet eine neue QEMU-Sitzung im Snapshot-Modus. Die Vorschau und ihr Paketlaufwerk bleiben unverändert.

Unter 0.8-r2 wurden 500 benannte TCP-Regeln mit verschiedenen Zielports für LAN → WAN und eine Gruppe mit der ersten und letzten Regel angelegt. Nach jedem Upgrade bis 1.0_rc1-r4 waren die SHA-256-Werte von `/etc/config/firewall` und `/etc/config/firewall_manager` unverändert. `fw4 check` bestand. Chrome zeigte die 500 Namen in Reihenfolge und die Gruppe in beiden Sprachen an. Es verblieben keine UCI-Vormerkungen. Vom Seitenaufruf bis zur Erkennung von Bestand und Menü vergingen einmalig 3,32 Sekunden auf Deutsch und 3,75 Sekunden auf Englisch. Das sind Einzelmessungen in der x86-64-VM. Sie erlauben keine Aussage zur Geschwindigkeit auf dem WR3000.

In der r4-Vorschau wurden Bestand, Bibliothek und Simulation in Chrome bei 1340 und 390 CSS-Pixeln Fensterbreite geprüft. Die Seite selbst blieb innerhalb des Fensters. Bei 390 Pixeln erfordern breite Tabellen horizontales Scrollen. Das ist eine Browserprüfung am Desktop, kein Test der Touch-Bedienung.

## 1.1-r1 am 28.12.2026

Ausgangspunkt ist `9cec405`. Das Labor verwendet OpenWrt 25.12.7 mit den für RC1 r4 dokumentierten Komponenten. Die Prüfung von `uci.rename` erfolgte anhand der WLAN-Ansicht im lokalen LuCI-Klon und der RPC-Implementierung in `rpcd-2026.10.04~d99f703e`. Für die Reihenfolge wurde die Schnittstelle `callOrder(config, sections)` im eingebundenen LuCI-Feed geprüft. Die RPC-Rechte kommen weiterhin aus LuCI. Die App hat keine zusätzlichen ACLs erhalten.

- `tools/lab-test --offline` prüft unter anderem die Erzeugung und Ablehnung von Portlisten, Bereichssuche, temporäre und dauerhafte Abschnittskennungen, unabhängige Kopien, Sortierung bei dazwischenliegenden Zonen, Gruppenaustausch, Rechteverlust und das Rücklesen ignorierter RPC-Aufrufe.
- `tools/lab-build` und `tools/lab-sign` erzeugten und prüften die beiden APKs mit 247 deutschen Texten. Zusammen belegen sie installiert 107.222 Byte. Die [ImageBuilder-Messung](wr3000.md) verwendet dasselbe Profil und dieselbe Referenz wie RC1 r4.
- `tools/lab-test --management` verwendet eine eigene Wegwerf-VM auf dem festen Loopback-Port 18084. Chrome markierte HTTPS als Favorit und prüfte den Filter nach dem Neuladen. Eine anonyme TCP-Regel mit `80 443 8080-8090` und Protokollierung sowie eine benannte UDP-Regel wurden nach einer Abbruchprobe zusammengefasst. Die ursprüngliche Reihenfolge und der vorhandene Abschnittsname blieben erhalten. Nach dem Ziehen und Anwenden bestätigte Traffic Rules die umgekehrte Reihenfolge. Die Sammeldeaktivierung, der JSON-Export, das Duplizieren und der Import ergaben drei getrennte Gruppen mit sechs deaktivierten Regeln. `fw4 check` bestand.
- Die Vorschau für 1.1 verwendet [Port 18093](http://127.0.0.1:18093/cgi-bin/luci/admin/network/firewall-manager). Für die automatische Gruppenabnahme und den Upgrade-Test ist weiterhin Port 18082 reserviert. Diese beiden Läufe nacheinander starten.

Die vollständige Abnahme mit `tools/lab-test --groups` für r1 endete mit „VM-Abnahme bestanden“. Der Aufruf der Gruppenansicht bei 390 und 1340 CSS-Pixeln Fensterbreite führte in Chrome zu keinem horizontalen Überlauf der Seite.

## 1.1-r2

Am 28.12.2026 wurde beim Abgleich mit den neun Standardregeln ein Problem im Gruppenimport gefunden. Die erste Fassung konnte unter anderem die Optionen `icmp_type` und `limit` exportieren, lehnte diese beim Einlesen jedoch ab. Revision 2 akzeptiert die geprüften ICMP-Typen und Ratenbegrenzungen sowie IGMP und ESP. Der Test `tools/lab-test --management` verglich zunächst alle neun Standardregeln nach Export und Erstellung des Importentwurfs. Aktionen und Bedingungen blieben erhalten. Die Kopien erhielten eigene Kennungen und wurden deaktiviert.

`tools/lab-test --upgrade` prüft jetzt die acht signierten APKs für 0.8-r2, 0.9-r1, 1.0_rc1-r4 und 1.1-r2 aus `.lab/packages/`. Der Durchlauf bestand mit 500 zusätzlichen Regeln und einer Gruppe. Die Prüfsummen von Firewall und Gruppen blieben erhalten. Chrome zeigte die Regeln in der erwarteten Reihenfolge an. Der einzelne Aufruf benötigte in der x86-64-VM 2,22 Sekunden auf Deutsch und 1,74 Sekunden auf Englisch.

Die beiden SDK-Pakete belegen installiert insgesamt 108.018 Byte (105,49 KiB). Das [WR3000-V1-Vergleichsimage](wr3000.md) enthält mit der App 154 Pakete und benötigt 34.370 Byte mehr im SquashFS als die Referenz mit LuCI. Es wurde keine Hardware beschrieben.

### Nachprüfung am 29.12.2026

Der erweiterte Managementtest verglich zusätzlich die dauerhaft gespeicherten Kopien der neun OpenWrt-Standardregeln mit den Originalen. Nach dem Import über den Dateidialog, Vormerken, Anwenden und Neuladen gehörten alle neun Kopien in der richtigen Reihenfolge zur neuen Gruppe. Ihre Aktivierung stand auf `0`. Abgesehen von Namen, Aktivierung und internen UCI-Feldern stimmten die Regeloptionen überein. Die Originalabschnitte blieben unverändert. `fw4 check` bestand. Die aus der TCP-Regel abgeleitete Dienstvorlage enthielt die Liste `[80, 443, "8080-8090"]`.

Die erneut gestartete Vorschau auf Port 18093 meldete die Installation von 1.1-r2. Der Bytevergleich der 15 über HTTP ausgelieferten Dateien mit dem Inhalt der signierten App-APK war erfolgreich. Das [JSON-Beispiel](architecture.md#gruppenverwaltung-in-11) wurde mit dem Importmodul für zwei Testzonen offline als Entwurf mit zwei deaktivierten Regeln und einer Gruppe geprüft.

Die vollständige Regression mit `tools/lab-test --groups` für 1.1-r2 endete mit „VM-Abnahme bestanden“. A1 bis A18 einschließlich Neustart, Zugriffsbeschränkungen, Sitzungskonflikten und Sprachwechsel bestanden. Der INPUT-Test zählte ein NEW-Paket und sieben ESTABLISHED-Pakete. Nach Neustart und nach den Vorlagen- und Sitzungstests war die Firewall-Prüfsumme gleich. Anschließend bestanden auch die Prüfung der sechs Routingregeln mit firewall4, die OSPF-Simulation und der Abgleich der Reihenfolge in Traffic Rules. Vor und nach der Deinstallation beider Pakete blieb die Firewall-Prüfsumme identisch.

Der lokale Freestyle-Job `tools/jenkins-local --snapshot` auf Basis von `9cec405` endete mit SUCCESS. Er führte `tools/ci-build` in einem frischen Arbeitsverzeichnis aus. Die deklarative Pipeline im Jenkinsfile war nicht Teil des Laufs. Alle Einträge aus `sources.sha256` und `SHA256SUMS` stimmten. Die APK-Signaturen wurden mit dem jeweiligen öffentlichen Laborschlüssel geprüft. Die entpackten Dateien beider Jenkins-APKs stimmten bytegenau mit den separat gebauten SDK-Paketen überein.

Das lokale Testarchiv `.lab/releases/luci-app-firewall-manager-1.1-r2-lab.tar.gz` hat SHA-256 `44e6570ce919ced8d18b7c9904861a8be449ade32a32dd734b83ff76bd3dc94c`. Der Stand wurde nicht als GitHub-Release veröffentlicht.

## 1.2-r1 am 29.12.2026

Ausgangspunkt ist Commit `27d0986`. Der Arbeitsstand ergänzt Netzwerkobjekte, Regelverknüpfungen und die Tests `tests/test_objects.js` und `tools/lab_objects.py`. Im Referenzklon von firewall4 wurde die Listenverarbeitung der beiden Adressfelder geprüft. In der LuCI-Anwendung des SDK-Feeds wurden die Anzeige der Adressen und die getrennte Eingabe von IP-Sets verglichen. Die APKs enthalten keine Änderung an der Standard-App, den RPC-Berechtigungen oder dem Startverhalten des Routers.

- `tools/lab-test --offline` bestand. Der Bereich 192.0.2.100 bis 192.0.2.150 deckte bei einer Prüfung über alle 256 Adressen genau die 51 erwarteten Hosts ab. Auch IPv6, ungültige Netzgrenzen, Überlappungen, Mehrfachverknüpfungen und das Entfernen von Referenzen wurden geprüft.
- `tools/lab-build` und `tools/lab-sign` erzeugten und prüften die App und die deutsche Übersetzung mit 270 Texten. Die installierte Gesamtgröße beträgt 121.144 Byte. Das [Vergleichsimage des WR3000 V1](wr3000.md) enthält 154 Pakete, das SquashFS wächst gegenüber 1.1-r2 um 3.568 Byte.
- `tools/lab-test --objects` bestand in einem frischen QEMU-Snapshot. Die Sitzung prüfte Abbruch, Anlage ohne Änderung der Firewall, JSON-Export und -Import sowie die Ablehnung eines doppelten Namens. Für HTTP und HTTPS wurden zwei DROP-Regeln von LAN nach WAN mit dem Quellobjekt Clients angelegt. Traffic Rules zeigte beide Regeln in der erwarteten Reihenfolge. `fw4 print` enthielt den Host 192.0.2.10 und für den Bereich 192.0.2.100 bis 192.0.2.103 das Präfix 192.0.2.100/30. Der Löschknopf war gesperrt. Die Änderung auf 192.0.2.11 erreichte beide Regeln und bestand `fw4 check`.
- Zur Prüfung einer manuellen Änderung setzte der Test über LuCIs UCI-Schnittstelle die Quelladresse der ersten Regel auf 198.51.100.10. Die deutsche Ansicht warnte und blockierte die nächste Objektänderung. Nach dem Vormerken der Trennung blieb die manuell gesetzte Adresse bestehen.
- In der [Vorschau auf Port 18094](http://127.0.0.1:18094/cgi-bin/luci/admin/network/firewall-manager) wurden alle 17 ausgelieferten statischen Dateien mit der signierten SDK-APK verglichen. Sie waren bytegleich. Chrome zeigte den neuen Reiter bei 390 CSS-Pixeln auf Deutsch und 1340 CSS-Pixeln auf Englisch ohne horizontalen Seitenüberlauf. Der Entwurf für den Bereich `2001:db8::1-2001:db8::f` wurde in beiden Ansichten abgebrochen.
- Die Wiederholung von `tools/lab-test --management` bestand einschließlich Portlisten, Gruppierung, Sortierung, Sammelbearbeitung und erneutem Einlesen der neun deaktivierten Standardregelkopien.
- `tools/lab-test --groups` endete für 1.2-r1 mit „VM-Abnahme bestanden“. A1 bis A18, Neustart, Sprachwechsel, Lesekonto und die sechs Routingregeln bestanden. Die Simulation wurde mit einem NEW- und neun ESTABLISHED-Paketen am INPUT-Zähler abgeglichen. Die Firewall-Prüfsummen vor und nach Deinstallation waren identisch.
- Der lokale Jenkins-Freestyle-Job `tools/jenkins-local --snapshot` auf Basis von `27d0986` baute die Pakete in einem frischen Arbeitsbereich mit `tools/ci-build`. Die deklarative Pipeline wurde nicht ausgeführt. Die Prüfsummen von Quellen und Artefakten sowie die APK-Signaturen waren gültig. Die entpackten Inhalte beider APKs stimmten bytegenau mit dem separaten SDK-Build überein. Das Archiv `.lab/releases/luci-app-firewall-manager-1.2-r1-lab.tar.gz` hat SHA-256 `c0979022ea5b342a4805a8cedb67ceafd391618c86ea17c66e7ebc31e46cfacd`.
- `tools/lab-test --upgrade` prüfte zehn signierte Pakete und die Folge 0.8-r2 → 0.9-r1 → 1.0_rc1-r4 → 1.1-r2 → 1.2-r1. Beide Konfigurationsdateien blieben unverändert. `fw4 check` bestand. Die Gruppe und alle 500 zusätzlichen Regeln erschienen in der richtigen Reihenfolge. Die Einzelmessungen in der x86-64-VM ergaben 1,57 Sekunden für Deutsch und 1,55 Sekunden für Englisch. Eine Messung auf dem WR3000 bleibt offen.
