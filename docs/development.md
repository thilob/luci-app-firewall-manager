# Entwicklung auf Manjaro

## 1. Katalog lokal prüfen

Im Verzeichnis firewall-manager mit Python 3 und jsonschema ab Version 4.18 ausführen. Falls jsonschema fehlt, entweder das Manjaro-Paket python-jsonschema verwenden oder eine virtuelle Umgebung einrichten.

```bash
python3 -m venv .venv
.venv/bin/python -m pip install 'jsonschema>=4.18,<5'
.venv/bin/python tests/test_catalog.py -v
```

Bei vorhandener Systeminstallation genügt `python3 tests/test_catalog.py -v`. Die Tests prüfen das Schema, ungültige Werte, DHCP und die Selektierbarkeit einzelner Dienste. Sie benötigen keinen Router.

## 2. Nach Erstellung des Makefiles von 0.1

Im gemeinsamen Workspace mit Bash ausführen. Nur einen Entwicklungsbaum verwenden. Vorhandene Feed-Einträge prüfen. Der Block hängt nur einen fehlenden Eintrag an und bricht bei einem abweichenden gleichnamigen Feed ab.

```bash
(
  set -eu
  cd openwrt
  repo="$(realpath ../firewall-manager)"
  test -f "$repo/luci-app-firewall-manager/Makefile"
  test -f feeds.conf || cp feeds.conf.default feeds.conf
  line="src-link fwmanager $repo"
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

Der Block setzt bereits eingerichtete Standardfeeds einschließlich LuCI voraus. Bei einem frischen Klon zuerst im openwrt-Verzeichnis `./scripts/feeds update -a` und `./scripts/feeds install -a` ausführen. Eine produktive .config vorher separat sichern. Für die VM einen eigenen Buildbaum mit x86/64 verwenden. Der zusätzliche LuCI-Klon dient zur Orientierung. Für den Build zählt der Feed im Buildbaum.

## 3. Paket bauen

Im openwrt-Verzeichnis in `make menuconfig` Ziel und Paket als Modul (M) wählen. Bei neuem Buildbaum zuerst die passende Toolchain und nötigen Abhängigkeiten vorbereiten. Ein Erstbuild kann längere Zeit dauern. Für Folgebuilds im vorbereiteten Baum gelten diese Befehle.

```bash
make package/feeds/fwmanager/luci-app-firewall-manager/compile V=s
find bin -type f \( -name 'luci-app-firewall-manager*.ipk' -o -name 'luci-app-firewall-manager*.apk' \)
```

Bei abweichender Verzeichnisstruktur das tatsächliche Ziel unter package/feeds prüfen. Paketformat und Abhängigkeiten müssen zur Testfirmware passen.

## 4. VM-Abnahme

1. Isolierte OpenWrt-x86-64-VM mit LuCI, Konsolenzugang und Snapshot vorbereiten. Buildstand und Versionen protokollieren.
2. In der VM vor Beginn `sha256sum /etc/config/firewall` und `uci changes firewall` festhalten.
3. Das zur VM passende Paket über die lokale LuCI-Paketverwaltung installieren. Signaturprüfung beibehalten, bei Bedarf signierten Testfeed verwenden.
4. Menü, Standardseite, Browserkonsole und fehlende Schreibrechte prüfen. Prüfsumme und ausstehende Änderungen vergleichen. Paket entfernen und erneut vergleichen.
5. Ab 0.4 zusätzlich definierte Testnetze verwenden. Vorherigen Snapshot sichern, je Fall die Differenz prüfen, Vorgang abbrechen oder anwenden und erwartetes Verhalten mit Testclients vergleichen. Bei Fehlern Snapshot wiederherstellen.

Pro Durchlauf Datum, Git-Stände, Firmware, Testfall, Soll, Ist und Ergebnis festhalten. Für Jenkins später einen festgelegten Git-Stand des Feeds statt des lokalen Pfads verwenden.
