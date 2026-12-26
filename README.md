# OpenWrt Firewall Manager

Version 0.2 von `luci-app-firewall-manager` zeigt unter **Netzwerk → Firewall Manager** die Zonen, Zonenweiterleitungen und Verkehrsregeln in UCI-Reihenfolge. Die Ansicht ist schreibgeschützt. Sie zeigt die Konfiguration der aktuellen LuCI-Sitzung einschließlich sichtbarer Vormerkungen. Den laufenden nftables-Regelsatz fragt sie nicht ab.

Über **UCI-Optionen** lassen sich die Abschnittskennung und alle gesetzten Optionen einsehen. Nach Änderungen in der Standard-Firewall die Seite neu laden. Für Builds und VM-Tests steht ein [lokales Labor](docs/labor.md) bereit.

## Einstieg

1. Den gemeinsamen Ordner mit `openwrt`, `luci`, `firewall4` und `firewall-manager` öffnen.
2. In `firewall-manager` die [lokalen Tests](docs/development.md) ausführen.
3. Für den Paketbau und die VM-Tests das [Labor einrichten](docs/labor.md).

## Geplanter Ablauf

In der Matrix **LAN → DMZ** wählen, die Vorlage **Webserver** öffnen, nur HTTPS markieren und den Zielhost 192.168.40.10 angeben. Die Vorschau zeigt eine neue TCP-Verbindung auf Port 443 sowie die passende FORWARD-Regel. Eine zusätzliche allgemeine Weiterleitung LAN → DMZ wäre zu weitreichend.

Ab 0.4 soll der Manager mehrere ausgewählte Dienste als [Regelgruppe](docs/architecture.md#regelgruppen-und-standard-luci) anzeigen. In LuCI unter **Netzwerk → Firewall → Traffic Rules** bleibt jeder Dienst eine einzeln bearbeitbare Regel. Wer dort eine Regel ändert, sieht den neuen Stand nach dem Neuladen auch im Manager.

## Unterlagen

- [Lastenheft und Abnahme](docs/requirements.md)
- [Architektur und Datenfluss](docs/architecture.md)
- [Meilensteine](docs/roadmap.md)
- [Build und Test](docs/development.md)
- [Vorlagenschema](template-schema.json) und [Webbeispiel](templates/web.json)

Die Lizenzentscheidung steht noch aus. Vor einer Veröffentlichung Lizenz und Herkunft eventuell übernommener Bestandteile prüfen.

Dieses Modul wurde mit Vibecoding erstellt.
