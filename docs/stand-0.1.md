# Bestandsaufnahme und Prüfprotokoll vom 26.12.2026

Dieser Bericht beschreibt die Ausgangslage vor Einrichtung des [SDK- und VM-Labors](labor.md).

Arbeitsverzeichnis war `openwrt-workspace/`. Alle vier Repositories waren vor Beginn ohne lokale Änderungen. Die Pfade sind relativ zum Arbeitsverzeichnis.

| Pfad | Branch | Geprüfter Commit |
|---|---|---|
| firewall-manager/ | main | 8d7bf4c25af0773ea21745bee340615542bad7de (Ausgangsstand) |
| openwrt/ | main | 6189edf2ca2a840e1c238b746102215bc60b9a44 |
| luci/ | master | 49ec4ab98ea4304ea24ecdb6ea09d7d8919e6712 |
| firewall4/ | master | 59a9db83258a532563e12eb61baac54f839d6634 |

OpenWrt lag zwei Commits hinter dem lokal bekannten origin/main. Es fand keine Aktualisierung statt. Die Quellrevision in `openwrt/package/network/config/firewall4/Makefile` entspricht dem firewall4-Klon. Dort zeigen `tests/03_rules/01_direction` und `root/usr/share/firewall4/templates/ruleset.uc` die Zuordnung zu INPUT, OUTPUT und FORWARD. In 0.1 erfolgt keine Regelauswertung.

## LuCI-Referenz und Umsetzung

Untersucht wurden in `luci/applications/` jeweils Makefile, Menü unter `root/usr/share/luci/menu.d/`, rpcd-Rechte unter `root/usr/share/rpcd/acl.d/` und JavaScript unter `htdocs/luci-static/resources/view/`.

- `luci-app-firewall` verwendet unter `admin/network/firewall` mit Reihenfolge 60 einen Alias auf die Zonenansicht. Die Views unter `firewall/` verwenden unter anderem UCI-Formulare oder Dateizugriffe. Die App besitzt dafür Lese- und Schreibrechte.
- `luci-app-watchcat` verweist direkt auf `watchcat.js`. Das Formular benötigt UCI-Zugriff, die ACL erlaubt auch die Ausführung des Watchcat-Skripts.
- `luci-app-firewall-manager/` übernimmt den direkten View-Aufruf mit eigenem Pfad `admin/network/firewall-manager` und Reihenfolge 61. Die statische View importiert nur `view`. Alle drei Formularaktionen sind gemäß `luci/modules/luci-base/htdocs/luci-static/resources/luci.js` deaktiviert. Ohne Backendzugriff entfällt eine eigene rpcd-ACL. Die Standard-App bleibt unabhängig.
- Das Makefile benötigt nur luci-base zur Laufzeit. Der externe Feed bindet `$(TOPDIR)/feeds/luci/luci.mk` ein, da der relative Pfad der Referenz-Apps innerhalb des LuCI-Feeds liegt. Englische Texte stehen in der View, die Übersetzung und die Vorlage unter `po/de/` und `po/templates/`. Das LuCI-Makefile erzeugt bei entsprechender Sprachauswahl das separate Sprachpaket.

## Nachweise und Grenzen

Die [lokalen Befehle](development.md) bestanden mit vier Katalogtests, drei Strukturtests, einem JavaScriptCore-Renderlauf und den gettext-Prüfungen. Geprüft wurden die Arbeitsdateien auf dem Entwicklungsrechner.

Im OpenWrt-Klon existierte nur `feeds.conf.default` als Feedvorgabe. Es fehlten `feeds.conf`, `feeds/`, `package/feeds/`, `.config`, `staging_dir/`, `build_dir/` und `bin/`. Damit waren weder ein eingebundener LuCI-Stand noch der lokale Feed oder eine vorbereitete Toolchain verfügbar. Es wurde kein Build gestartet und kein Paket erzeugt.

Im Workspace lag kein VM-Image vor. Auch `qemu-system-x86_64` im Suchpfad und `/dev/kvm` fehlten. Es stand keine isolierte Test-VM für die Abnahme bereit. Firmware, Installation, echte LuCI-Anzeige, Entfernung und Firewall-Prüfsummen sind offen. Die [Entwicklungsanleitung](development.md) beschreibt die noch erforderlichen Schritte ab Abschnitt 3.
