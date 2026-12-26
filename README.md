# OpenWrt Firewall Manager

Das Paketgerüst für `luci-app-firewall-manager` 0.1 enthält eine statische Startseite unter **Netzwerk → Firewall Manager**. Sie stellt die geplanten Funktionen vor und greift nicht auf die Firewallkonfiguration zu. Paketbuild und VM-Abnahme stehen aus.

## Einstieg

1. Den gemeinsamen Ordner mit `openwrt`, `luci`, `firewall4` und `firewall-manager` öffnen.
2. In `firewall-manager` die [lokalen Tests](docs/development.md) ausführen.
3. Vor der Integration die [Referenzstände und offenen Prüfungen](docs/stand-0.1.md) lesen.

## Geplanter Ablauf

In der Matrix **LAN → DMZ** wählen, die Vorlage **Webserver** öffnen, nur HTTPS markieren und den Zielhost 192.168.40.10 angeben. Die Vorschau zeigt eine neue TCP-Verbindung auf Port 443 sowie die passende FORWARD-Regel. Eine zusätzliche allgemeine Weiterleitung LAN → DMZ wäre zu weitreichend.

## Unterlagen

- [Lastenheft und Abnahme](docs/requirements.md)
- [Architektur und Datenfluss](docs/architecture.md)
- [Meilensteine](docs/roadmap.md)
- [Build und Test](docs/development.md)
- [Vorlagenschema](template-schema.json) und [Webbeispiel](templates/web.json)

Die Lizenzentscheidung steht noch aus. Vor einer Veröffentlichung Lizenz und Herkunft eventuell übernommener Bestandteile prüfen.
