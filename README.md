# OpenWrt Firewall Manager

Entwicklungsstart für `luci-app-firewall-manager`. Dieses Repository enthält die Spezifikation, den Vorlagenkatalog und ausführbare Katalogtests. Das installierbare Paket entsteht im ersten Arbeitsauftrag.

## Einstieg in VS Code

1. Öffne den gemeinsamen Ordner mit den Geschwisterverzeichnissen `openwrt`, `luci`, `firewall4` und `firewall-manager`.
2. Öffne ein Terminal in `firewall-manager`. Führe `python3 tests/test_catalog.py -v` aus. Fehlt jsonschema, folge der [Entwicklungsanleitung](docs/development.md).
3. Gib Codex den Auftrag „Lies firewall-manager/AGENTS.md und führe firewall-manager/initial-prompt.md aus.“
4. Prüfe danach im eigenen Repository `git status --short` und die neu angelegten Dateien. Die Integration ins Buildsystem folgt erst mit vorhandenem Paket.

## Beispiel

In der Matrix **LAN → DMZ** wählen, die Vorlage **Webserver** öffnen, nur HTTPS markieren und den Zielhost 192.168.40.10 angeben. Die Vorschau zeigt eine neue TCP-Verbindung auf Port 443 sowie die passende FORWARD-Regel. Eine zusätzliche allgemeine Weiterleitung LAN → DMZ wäre zu weitreichend.

## Unterlagen

- [Lastenheft und Abnahme](docs/requirements.md)
- [Architektur und Datenfluss](docs/architecture.md)
- [Meilensteine](docs/roadmap.md)
- [Build und Test](docs/development.md)
- [Vorlagenschema](template-schema.json) und [Webbeispiel](templates/web.json)

Die Lizenzentscheidung steht noch aus. Vor einer Veröffentlichung Lizenz und Herkunft eventuell übernommener Bestandteile prüfen.
