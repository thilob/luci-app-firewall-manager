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

Für eine Vorschau mit bereits installierten Paketen nach `tools/lab-sign` den Befehl `tools/lab-test --preview` ausführen. Die VM ist nach der Bereitschaftsmeldung unter [Firewall Manager auf Port 18088](http://127.0.0.1:18088/cgi-bin/luci/admin/network/firewall-manager) erreichbar. Der Modus prüft die Firewall-Prüfsumme nach der Installation. Das serielle Protokoll liegt in `.lab/preview-18088-serial.log`. Im Vordergrund beendet Strg+C die VM. Bei Start als Benutzerdienst mit dem Namen `firewall-manager-preview-08` beendet `systemctl --user stop firewall-manager-preview-08` den Dienst.

Eine weitere Vorschau lässt sich mit einem freien lokalen Port starten, etwa mit `FM_PREVIEW_PORT=18089 tools/lab-test --preview`. Die Ports 18081 und 18082 sind für die Konsolen-VM und die automatische Abnahme reserviert. Das Protokoll enthält den gewählten Port im Dateinamen.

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
