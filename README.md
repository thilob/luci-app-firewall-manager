# OpenWrt Firewall Manager

Version 0.3 von `luci-app-firewall-manager` zeigt unter **Netzwerk → Firewall Manager** die Zonen, Zonenweiterleitungen und Verkehrsregeln in UCI-Reihenfolge. Die Ansicht ist schreibgeschützt. Sie zeigt die Konfiguration der aktuellen LuCI-Sitzung einschließlich sichtbarer Vormerkungen. Den laufenden nftables-Regelsatz fragt sie nicht ab.

Über **UCI-Optionen** lassen sich die Abschnittskennung und alle gesetzten Optionen einsehen. Nach Änderungen in der Standard-Firewall die Seite neu laden. Für Builds und VM-Tests steht ein [lokales Labor](docs/labor.md) bereit.

## Einstieg

1. Den gemeinsamen Ordner mit `openwrt`, `luci`, `firewall4` und `firewall-manager` öffnen.
2. In `firewall-manager` die [lokalen Tests](docs/development.md) ausführen.
3. Für den Paketbau und die VM-Tests das [Labor einrichten](docs/labor.md).

## Dienste und Regelvorschau

Im Reiter **Dienstbibliothek** lassen sich 21 Dienste aus elf Vorlagen einzeln auswählen. Die Suche nach `443` findet HTTPS und QUIC, `tcp 443` nur HTTPS. Bei einem Filterwechsel bleibt die Auswahl erhalten.

Unter **Regelvorschau** Richtung, Zonen, IP-Familie und Aktion wählen. Optional einzelne Hostadressen eintragen. Das Ergebnis zeigt je Dienst einen UCI-Entwurf mit Position und möglichen Überschneidungen. Der Entwurf bleibt im Browser und verschwindet beim Neuladen. In **Traffic Rules** ändert sich damit noch nichts.

## Geplanter Ablauf

In der Matrix **LAN → DMZ** wählen, die Vorlage **Webserver** öffnen, nur HTTPS markieren und den Zielhost 192.168.40.10 angeben. Die Vorschau zeigt eine neue TCP-Verbindung auf Port 443 sowie die passende FORWARD-Regel. Eine zusätzliche allgemeine Weiterleitung LAN → DMZ wäre zu weitreichend.

Ab 0.4 soll der Manager mehrere ausgewählte Dienste als [Regelgruppe](docs/architecture.md#regelgruppen-und-standard-luci) anzeigen. In LuCI unter **Netzwerk → Firewall → Traffic Rules** bleibt jeder Dienst eine einzeln bearbeitbare Regel. Wer dort eine Regel ändert, sieht den neuen Stand nach dem Neuladen auch im Manager.

## Unterlagen

- [Lastenheft und Abnahme](docs/requirements.md)
- [Architektur und Datenfluss](docs/architecture.md)
- [Meilensteine](docs/roadmap.md)
- [Build und Test](docs/development.md)
- [Größenprüfung für den Cudy WR3000 V1](docs/wr3000.md)
- [Vorlagenschema](template-schema.json) und [Webbeispiel](templates/web.json)

Die Lizenzentscheidung steht noch aus. Vor einer Veröffentlichung Lizenz und Herkunft eventuell übernommener Bestandteile prüfen.

Dieses Modul wurde mit Vibecoding erstellt.
