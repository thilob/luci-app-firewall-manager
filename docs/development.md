# Entwicklung auf Manjaro

Für den getesteten SDK-Aufbau und automatisierte Tests siehe [Lokales Labor](labor.md). Die Abschnitte 3 und 4 beschreiben alternativ einen vollständigen OpenWrt-Buildbaum. Den Projektordner mit eingebettetem SDK niemals als Ganzes durch den Feedscanner durchsuchen lassen.

## 1. Katalog lokal prüfen

Im Verzeichnis firewall-manager mit Python 3 und jsonschema ab Version 4.18 ausführen. Falls jsonschema fehlt, entweder das Manjaro-Paket python-jsonschema verwenden oder eine virtuelle Umgebung einrichten.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install 'jsonschema>=4.18,<5'
.venv/bin/python tests/test_catalog.py -v
```

Bei vorhandener Systeminstallation genügt `python3 tests/test_catalog.py -v`. Die Tests prüfen das Schema, ungültige Werte, DHCP und die Selektierbarkeit einzelner Dienste. Sie benötigen keinen Router.

## 2. Paketstruktur und Bestandsansicht lokal prüfen

In `firewall-manager/` ausführen. Der Strukturtest benötigt nur die Python-Standardbibliothek. Die weiteren Prüfungen verwenden GNU gettext und die JavaScriptCore-Shell aus WebKitGTK am lokalen Manjaro-Pfad.

```bash
python3 tests/test_package.py -v
/usr/lib/webkit2gtk-4.1/jsc tests/test_view.js
app=luci-app-firewall-manager
msgfmt --check -o /dev/null "$app/po/de/firewall-manager.po"
msgcmp "$app/po/de/firewall-manager.po" "$app/po/templates/firewall-manager.pot"
../luci/build/i18n-scan.pl "$app" | msgcmp "$app/po/de/firewall-manager.po" -
```

Der Strukturtest prüft Menü-JSON, View-Zuordnung, Abhängigkeit und die getrennten UCI-Rechte für firewall und firewall_manager. Der JS-Test ersetzt die LuCI-Funktionen durch einfache Testfunktionen. Die Übersetzungsprüfungen gleichen den deutschen Katalog mit Vorlage und View ab. Diese Tests ersetzen weder Paketbau noch Browserprüfung.

Für alle lokalen Tests einschließlich Größenprüfung, Suche, Gruppenmodell, eigenen Vorlagen, Regelanalyse, Paketsimulation und Regelvorschau genügt `tools/lab-test --offline`. Der Test verwendet den LuCI-Feed unter `.lab/luci` oder ersatzweise den Nachbarklon. Der Adresstest lädt die dortige Implementierung von `validation.js`.

Der Paketbau benötigt auf dem Buildrechner ebenfalls Python mit jsonschema. Der Feed-Link muss die Verzeichnisstruktur des Projekts erhalten. `tools/build_catalog.py` liest die öffentliche Liste `templates/public.txt`, validiert die Vorlagen und erzeugt die Ressource im Buildverzeichnis. Neue öffentliche Vorlagen dort explizit eintragen und die übersetzten Anzeigenamen prüfen. Für die neuen Dienste siehe [IANA zu LDAP](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml?search=ldap) und [IANA zu MQTT](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml?search=mqtt).

## 3. Feed manuell einrichten

Der ursprüngliche [lokale Ausgangsstand](stand-0.1.md) ist ein frischer Klon. In einem ausdrücklich für die VM vorgesehenen OpenWrt-Buildbaum zuerst die Standardfeeds vorbereiten und den tatsächlichen LuCI-Stand protokollieren.

```bash
cd openwrt
./scripts/feeds update -a
./scripts/feeds install -a
test -f feeds/luci/luci.mk
git -C feeds/luci rev-parse HEAD
cd ..
```

Bei abweichender LuCI-Revision die in der Bestandsaufnahme genannten Dateien mit dem Referenzklon vergleichen. Danach den lokalen Feed einbinden.

Im gemeinsamen Workspace mit Bash ausführen. Nur einen Entwicklungsbaum verwenden. Vorhandene Feed-Einträge prüfen. Der Block hängt nur einen fehlenden Eintrag an und bricht bei einem abweichenden gleichnamigen Feed ab.

```bash
(
  set -eu
  cd openwrt
  repo="$(realpath ../firewall-manager)"
  test -f "$repo/luci-app-firewall-manager/Makefile"
  test -f feeds.conf || cp feeds.conf.default feeds.conf
  mkdir -p "$repo/.lab/feed"
  ln -sfn "$repo/luci-app-firewall-manager" "$repo/.lab/feed/luci-app-firewall-manager"
  line="src-link fwmanager $repo/.lab/feed"
  if grep -Eq '^[[:space:]]*src-[^[:space:]]+[[:space:]]+fwmanager([[:space:]]|$)' feeds.conf
  then
    grep -Fxq "$line" feeds.conf || { echo "Feed fwmanager prüfen"; exit 1; }
  else
    printf '\n%s\n' "$line" >> feeds.conf
  fi
  ./scripts/feeds update fwmanager
  ./scripts/feeds install -p fwmanager luci-app-firewall-manager
)
```

Der Block setzt bereits eingerichtete Standardfeeds einschließlich LuCI voraus. Eine produktive .config vorher separat sichern. Für die VM einen eigenen Buildbaum mit x86/64 verwenden. Der zusätzliche LuCI-Klon dient zur Orientierung. Für den Build zählt der Feed im Buildbaum.

## 4. Paket bauen

Im OpenWrt-Verzeichnis mit `make menuconfig` x86 und x86_64, LuCI, die Standard-Firewall-App und unter LuCI → Applications `luci-app-firewall-manager` als Modul (M) wählen. Für Deutsch auch die LuCI-Sprache Deutsch aktivieren. Konfiguration speichern. Im frischen Entwicklungsbaum zunächst `make defconfig`, `make tools/install V=s` und `make toolchain/install V=s` ausführen. Für den Paketbau im vorbereiteten Baum gelten diese Befehle.

```bash
make package/feeds/fwmanager/luci-app-firewall-manager/compile V=s
find bin -type f \( -name 'luci-app-firewall-manager*.ipk' -o -name 'luci-app-firewall-manager*.apk' -o -name 'luci-i18n-firewall-manager-de*.apk' -o -name 'luci-i18n-firewall-manager-de*.ipk' \)
```

Bei abweichender Verzeichnisstruktur das tatsächliche Ziel unter package/feeds prüfen. Paketformat und Abhängigkeiten müssen zur Testfirmware passen.

## 5. Manuelle VM-Abnahme

1. Isolierte OpenWrt-x86-64-VM mit LuCI, Konsolenzugang und Snapshot vorbereiten. Buildstand und Versionen protokollieren.
2. Vor Beginn prüfen, dass Netzwerk → Firewall lädt und der neue Menüpunkt fehlt. In der VM vor Beginn `sha256sum /etc/config/firewall` und `uci changes firewall` festhalten.
3. Das zur VM passende Paket über die lokale LuCI-Paketverwaltung installieren. Signaturprüfung beibehalten, bei Bedarf signierten Testfeed verwenden.
4. Direkt nach Installation beide Befehle aus Schritt 2 wiederholen. Prüfsumme und Ausgabe müssen dem Ausgangsstand entsprechen. Für Deutsch zusätzlich `luci-i18n-firewall-manager-de` installieren.
5. LuCI neu laden. Netzwerk → Firewall Manager auf Deutsch und Englisch öffnen. Nur ein neuer Eintrag, Version 1.0 RC1 und sieben Reiter sichtbar. Die Matrix per Tastatur bedienen. LAN → WAN, WAN → Router, Router → LAN und die Diagonale prüfen. Im Assistenten Richtung und Zonen kontrollieren. In der Bibliothek nach `TCP 443` suchen, HTTPS markieren, den Entwurf prüfen und die Auswahl wieder aufheben. Zonen und Verkehrsregeln einschließlich ihrer Reihenfolge mit der Standardseite vergleichen. Die Detailansicht muss sich per Tastatur öffnen lassen. Bestätigungsdialog abbrechen. Die Vormerkungen müssen unverändert bleiben. Browserkonsole auf JavaScript-Fehler prüfen. Netzwerk → Firewall erneut öffnen. Beide Befehle wiederholen und vergleichen.
   - Für INPUT, OUTPUT und FORWARD die Zonen in Grafik und UCI-Differenz vergleichen. Bei INPUT muss der Router das Ziel sein, bei OUTPUT die Quelle.
   - Die Aktionen ACCEPT, REJECT und DROP nacheinander auswählen. Die Vorschau muss bei jeder Änderung verschwinden. Nach erneuter Anzeige die Entscheidung in der Beschriftung mit der Grafik vergleichen.
   - Für HTTPS und QUIC mit IPv6-Adressen müssen zwei getrennte Paketwege mit TCP und UDP auf Zielport 443 erscheinen. Für DHCPv4 als Server die Anfrage mit Quellport 68 und Zielport 67 prüfen.
   - Eigene Vorlage aus einer einzelnen TCP-Regel ableiten. Im Export dürfen weder Regelname noch Adressen, Zonen oder Aktion enthalten sein. Eine Datei mit zusätzlichem Feld ablehnen, die gültige Datei importieren und den Dialog abbrechen. Die Vormerkungen müssen unverändert bleiben.
   - Im separaten Testsnapshot die Vorlage anwenden und nach Neustart in der Bibliothek auswählen. Beim Bearbeiten zuerst dieselbe und danach eine höhere Version probieren. Zielport im neuen Entwurf kontrollieren. Nach dem Löschen der Vorlage die ursprünglichen Regeln und Gruppen vergleichen.
   - Für A6 eine IPv4-Sperre mit TCP-Portbereich 400 bis 500 und Zielnetz 192.168.40.0/24 vor einer Freigabe für 192.168.40.10 auf TCP 443 anlegen. In Regelanalyse und Vorschau die Nummer der Sperre prüfen. Für A10 die Sperre deaktivieren. Der Hinweis muss nun das Überspringen erklären. Eine weitere identische Freigabe muss als redundant erscheinen. Reihenfolge mit Traffic Rules abgleichen.
   - Die Simulation mit TCP und UDP, je einer IPv4- und IPv6-Adresse sowie den drei Richtungen prüfen. Beim Wechsel der Felder muss das alte Ergebnis verschwinden. Ungültige Adressen und Ports ablehnen. Mit einer aktiven externen Einbindung oder dem Hinweis auf eigene Ketten müssen NEW und ESTABLISHED jeweils „Unklar“ melden. Vor und nach der Simulation alle Vormerkungen vergleichen.
6. Gegebenenfalls zuerst das neue Sprachpaket, dann die App entfernen. LuCI neu laden. Nur der eigene Menüpunkt muss verschwinden, die Standardseite muss weiter funktionieren. Beide Befehle erneut vergleichen. Jede Abweichung protokollieren.
7. Ab 0.4 zusätzlich definierte Testnetze verwenden. Vorherigen Snapshot sichern, je Fall die Differenz prüfen, Vorgang abbrechen oder anwenden und erwartetes Verhalten mit Testclients vergleichen. Bei Fehlern Snapshot wiederherstellen.

Pro Durchlauf Datum, Git-Stände, Firmware, Testfall, Soll, Ist und Ergebnis festhalten. Der [Jenkins-Build](jenkins.md) exportiert die Revisionen aus dem geprüften SDK und protokolliert die Quellstände.

## Dienstbibliothek prüfen

Neue Vorlagen in `templates/public.txt` aufnehmen und die [Dienstübersicht](services.md) ergänzen. Mit `tools/lab-test --offline` Schema, Suche, Übersetzung in UCI und Simulation prüfen. Bei TCP und UDP muss ein Zielport vorhanden sein. Für OSPF müssen Vorlagen mit Portangaben scheitern. Die Suche nach `ip 89` muss OSPFv2 und OSPFv3 finden. Der Gruppentest in `tools/lab-test --groups` prüft zusätzlich gemischte Regeln mit und ohne Ports in LuCI und firewall4.

## Gruppenverwaltung in 1.1 prüfen

Nach `tools/lab-build` und `tools/lab-sign` im Projektverzeichnis ausführen.

```bash
tools/lab-test --management
tools/lab-test --groups
tools/lab-test --upgrade
```

Der erste Lauf prüft die neuen Funktionen auf Port 18084. Der zweite deckt die bestehenden Anwendungsfälle A1 bis A18 einschließlich Neustart und Deinstallation ab. Der dritte benötigt zusätzlich signierte Altversionen und testet die Migration bis zur aktuellen Revision. Die letzten beiden verwenden denselben Port 18082. Einzelheiten und Voraussetzungen stehen im [Laborbericht](labor.md#11-r2).

Die [Beispieldatei für den Gruppenimport](architecture.md#gruppenverwaltung-in-11) verwendet UCI-Feldnamen. Für den Vergleich mit einer eigenen Dienstvorlage `dest_port` in der Gruppendatei und `destination_port` in der Vorlage beachten. Beim Abbrechen der Importvorschau dürfen keine neuen Vormerkungen entstehen.

## Netzwerkobjekte in 1.2 prüfen

`tools/lab-test --offline` enthält `tests/test_objects.js`. Die Tests prüfen unter anderem alle 256 Adressen eines Testnetzes gegen die Präfixe eines Bereichs, IPv6, ungültige Netze, mehrfache Verwendungen, Löschschutz und Änderungen durch eine andere Sitzung.

Nach Paketbau und Signatur startet `tools/lab-test --objects` einen isolierten Gast auf Port 18084. Dieser Lauf und `--management` verwenden dieselbe Portweiterleitung und müssen nacheinander laufen. Für `--upgrade` müssen neben den vorherigen Laborpaketen auch beide signierten APKs von 1.1-r2 vorhanden sein.
