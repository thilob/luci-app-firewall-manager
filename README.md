# OpenWrt Firewall Manager

Der Entwicklungsstand 1.2 von `luci-app-firewall-manager` zeigt unter **Netzwerk → Firewall Manager** die Zonen, Zonenweiterleitungen und Verkehrsregeln in UCI-Reihenfolge. Die Bestandsansicht zeigt die Konfiguration der aktuellen LuCI-Sitzung einschließlich sichtbarer Vormerkungen. Den laufenden nftables-Regelsatz fragt sie nicht ab.

Über **UCI-Optionen** lassen sich die Abschnittskennung und alle gesetzten Optionen einsehen. Nach Änderungen in der Standard-Firewall die Seite neu laden. Für Builds und VM-Tests steht ein [lokales Labor](docs/labor.md) bereit.

## Einstieg

1. Den gemeinsamen Ordner mit `openwrt`, `luci`, `firewall4` und `firewall-manager` öffnen.
2. In `firewall-manager` die [lokalen Tests](docs/development.md) ausführen.
3. Für den Paketbau und die VM-Tests das [Labor einrichten](docs/labor.md).

## Netzwerkobjekte in 1.2

1. **Netzwerkobjekte** öffnen. Einen eindeutigen Namen wie `Arbeitsplätze` vergeben. Je Zeile einen Host, ein Netz in CIDR-Schreibweise oder einen Bereich mit zwei vollständigen Adressen eingeben.
2. **Änderungen prüfen** wählen, bestätigen und die LuCI-Änderungen prüfen. Nach dem Speichern die Ansicht neu laden.
3. In der **Dienstbibliothek** die Dienste markieren und die **Regelvorschau** öffnen. Richtung, Zonen und passende IP-Familie einstellen. Ein **Quellobjekt** oder **Zielobjekt** auswählen. Auch beide Seiten können Objekte verwenden. Die Auswahl ersetzt die manuelle Adresse auf derselben Seite.
4. In der Vorschau die einzelnen Adressen und Präfixe prüfen. Nach der Übernahme bleiben die Regeln in **Traffic Rules** sichtbar. Das Objekt zeigt die verknüpften Regeln mit Position und Richtung der Verknüpfung an.

Beispiel für ein IPv4-Objekt mit drei Einträgen

```text
192.0.2.10
192.0.2.64/28
192.0.2.100-192.0.2.150
```

Auch IPv6 ist möglich, etwa `2001:db8::10` oder `2001:db8:20::/64`. Für jede IP-Familie ein eigenes Objekt anlegen. Einträge dürfen sich nicht überschneiden. Der Manager zerlegt Bereiche in passende Präfixe und akzeptiert bis zu 128 resultierende Adressen oder Präfixe je Objekt.

**Änderungen und Löschschutz.** Beim Bearbeiten zeigt die Vorschau alle betroffenen Regeln. Weicht eine verknüpfte Adresse oder die IP-Familie vom erwarteten Stand ab, ist die Aktualisierung gesperrt. Die Regel in Traffic Rules prüfen. Über **Verknüpfung lösen und Adressen behalten** bleibt die aktuelle Regel erhalten. Ein Objekt lässt sich erst nach dem Lösen aller Verknüpfungen löschen. Auch bei einer Deinstallation bleiben die zuletzt übernommenen Adressen in den Regeln erhalten.

**Austausch.** Ein JSON-Export enthält den Objektnamen und die eingegebenen Adressen. Die Datei vertraulich behandeln. Ein Import bis 16 KiB öffnet einen neuen Entwurf. Verknüpfungen werden nicht mitübertragen. Regelkopien und Gruppenimporte verwenden die konkreten Adressen als unabhängige Kopien. [Speicherformat und Grenzen](docs/architecture.md#netzwerkobjekte-in-12)

## Paketsimulation in 0.9

Unter **Paketsimulation** für Quelle und Ziel jeweils Zone oder **Dieser Router**, eine einzelne IP-Adresse angeben. IP-Familie und Protokoll wählen. Für TCP und UDP beide Ports eingeben. Bei OSPF, EIGRP, PIM und VRRP entfallen die Portfelder. **Paket simulieren** zeigt die Richtung, übersprungene Regeln, den ersten Treffer oder die Rückfallrichtlinie. Die Nummern entsprechen den Verkehrsregeln. Änderungen an den Eingaben löschen das vorige Ergebnis.

- **NEW** beschreibt ein Paket einer neuen Verbindung.
- **ESTABLISHED** setzt voraus, dass die Verbindungsverfolgung das Paket bereits einer bestehenden Verbindung zugeordnet hat. Dieser Treffer kommt im Standardablauf vor den Verkehrsregeln.

Zum Ausprobieren in der Standard-VM IPv4 und UDP wählen. Als Quelle WAN, `192.0.2.1`, Port 67 und als Ziel **Dieser Router**, `192.0.2.2`, Port 68 angeben. Port 68 trifft auf „Allow-DHCP-Renew“. Anschließend den Zielport auf 69 ändern und erneut simulieren. Für NEW greift nun die WAN-Richtlinie REJECT, für ESTABLISHED weiterhin ACCEPT. Die Dokumentationsadressen dienen nur dem Vergleich. Die gewählten Zonen geben den Pfad vor.

Bei eigenen nftables-Ketten das Kontrollkästchen aktivieren. Dann meldet die Simulation für beide Zustände „Unklar“. Sie verwendet die aktuelle LuCI-Sitzung einschließlich Vormerkungen und sendet keine Testpakete. Die [Modellgrenzen](docs/architecture.md#paketsimulation-in-09) gelten auch für ein angezeigtes ACCEPT.

## Regelanalyse in 0.8

Der Reiter **Regelanalyse** zeigt Überschneidungen zwischen Verkehrsregeln. In der **Regelvorschau** erscheinen die Hinweise für jeden neu geplanten Dienst. Die Nummern verweisen auf die Reihenfolge unter **Traffic Rules**. Globale Regeln können in firewall4 vor einer Zonenregel mit kleinerer Nummer greifen.

Beispiel für LAN → DMZ mit TCP und IPv4. Eine frühere DROP-Regel für das Zielnetz `192.168.40.0/24` und die Ports `400-500` verdeckt eine spätere HTTPS-Freigabe an `192.168.40.10`. Ist die Sperre deaktiviert, wird sie sichtbar übersprungen. Eine weitere Freigabe mit identischem Geltungsbereich und gleicher Aktion wäre redundant.

Die Prüfung verändert weder Regeln noch Reihenfolge. Teilweise Überschneidungen und unklare Bedingungen sind Hinweise zur manuellen Prüfung. Die [statische Analyse](docs/architecture.md#regelanalyse-in-08) kann keine Erreichbarkeit garantieren.

## Zonenmatrix

Die **Zonenmatrix** zeigt die Quelle in der Zeile und das Ziel in der Spalte. **Dieser Router** steht als Ziel für INPUT und als Quelle für OUTPUT. Zwischen zwei Zonen gilt FORWARD. Die Diagonale bewertet nur gerouteten Verkehr innerhalb derselben Zone. Lokale Geräte im selben Layer-2-Netz können direkt kommunizieren.

Eine Zelle auswählen, um die zugehörigen Regeln, Weiterleitungen und die Rückfallrichtlinie zu sehen. **Regelassistent öffnen** führt mit dieser Richtung in die Dienstbibliothek. Ein Pfadwechsel leert Adressen, Aktion und DHCP-Rolle im lokalen Entwurf. Die Dienstauswahl bleibt erhalten. Der Klick legt keine Regel an.

Die Farben und Beschriftungen beschreiben die [Konfiguration für neue Verbindungen](docs/architecture.md#zonenmatrix-in-05). Die Matrix kann weder tatsächliche Erreichbarkeit noch die Wirkung externer Filter garantieren.

## Dienste und Regelvorschau

Im Reiter **Dienstbibliothek** lassen sich [74 mitgelieferte Dienste aus 31 Vorlagen](docs/services.md) sowie eigene Dienste einzeln auswählen. Die Suche nach `443` findet HTTPS und QUIC, `tcp 443` nur HTTPS. Mit `routing` erscheinen alle 15 Routing-Einträge, mit `ip 89` beide OSPF-Varianten. Bei einem Filterwechsel bleibt die Auswahl erhalten.

Unter **Regelvorschau** Richtung, Zonen, IP-Familie und Aktion wählen. Optional einzelne Hostadressen eintragen. Das Ergebnis zeigt je Dienst einen UCI-Entwurf mit Position und möglichen Überschneidungen. Der Entwurf bleibt im Browser und verschwindet beim Neuladen. In **Traffic Rules** ändert sich damit noch nichts.

### Paketweg in 0.6

Die Vorschau zeigt je Dienst die Quelle, die Firewallentscheidung und das Ziel. Bei INPUT ist der Router das Ziel, bei OUTPUT die Quelle. Bei FORWARD verläuft der Weg zwischen Zonen. Ein unterbrochener Pfeil und die Beschriftung „Gesperrtes Ziel“ markieren DROP und REJECT. Die Erklärung beschreibt die Wirkung bei einem Treffer. Ob die Regel tatsächlich erreicht wird, hängt unter anderem von früheren Regeln ab.

## Eigene Vorlagen in 0.7

1. **Eigene Vorlagen** öffnen. Eine vorhandene Regel für TCP oder UDP mit Zielport, Portbereich oder Portliste oder eine portlose Regel für OSPF, EIGRP, PIM oder VRRP auswählen und **Aus Regel ableiten** anklicken. Alternativ mit dem Beispiel beginnen oder eine JSON-Datei bis 64 KiB importieren.
2. Im JSON-Editor Kennung, Namen, Richtung und Dienste prüfen. Das Ableiten entfernt Adressen, Zonennamen, Regelnamen, Kommentare und Aktionen. Vor **JSON exportieren** selbst eingegebene Freitexte auf vertrauliche Angaben prüfen.
3. **Änderungen prüfen** und die Vorlage bestätigen. Der Import allein speichert nichts. Nach dem Vormerken steht die Vorlage in der Dienstbibliothek zur Verfügung. Zum dauerhaften Speichern die LuCI-Änderungen prüfen und anwenden.
4. Zum Aktualisieren **Vorlage bearbeiten** wählen, die Kennung beibehalten und die Version erhöhen. Beim Löschen oder Ändern bleiben vorhandene Regeln in **Traffic Rules** erhalten.

Die [Formatgrenzen und die Speicherung](docs/architecture.md#eigene-vorlagen-in-07) sind in der Architektur beschrieben.

## Regeln und Gruppen bearbeiten

1. Für mehrere Dienste einen Gruppennamen eingeben. Ein optionaler Regelname dient bei mehreren Diensten als Präfix. Bei einer Namenskollision ergänzt der Manager eine Nummer.
2. **Regeln anzeigen** und **Änderungen prüfen** öffnen. Erst **Bestätigen und vormerken** legt die angezeigten Änderungen in der LuCI-Sitzung ab.
3. Über **Alle LuCI-Änderungen prüfen** sämtliche offenen Änderungen prüfen. **Speichern und Anwenden** in LuCI betrifft auch Vormerkungen anderer Seiten derselben Sitzung.
4. Unter **Regelgruppen** Mitglieder auswählen. Aktivieren, Deaktivieren und **Aktion ändern** betreffen die Auswahl. Herauslösen und Auflösen lassen Firewallregeln bestehen. Das gesonderte Löschen entfernt die bestätigten Regeln.

Bei veraltetem Bestand neu laden und die Vorschau wiederholen. Nach Teilfehlern die tatsächlichen Vormerkungen überprüfen. Ohne vollständige Berechtigung bleibt die Ansicht lesend.

## Neue Funktionen in 1.1

**Bestehende Regeln gruppieren.** Unter **Regelgruppen → Regeln auswählen, gruppieren und sortieren** mindestens zwei ungebundene Regeln markieren, einen Gruppennamen eingeben und **Auswahl gruppieren** öffnen. Bei anonymen Abschnitten zeigt die Vorschau die neuen dauerhaften Kennungen. Bereits benannte Regeln behalten ihre Kennung. Anzeigenamen, Optionen und Reihenfolge bleiben erhalten. Nach dem Auflösen bleiben die vergebenen Abschnittskennungen bestehen.

**Mehrfachauswahl.** Nach Regelname, Zone oder Protokoll filtern und **Sichtbare auswählen** nutzen. Beim Filtern bleiben auch vorher markierte Regeln ausgewählt. Den Zähler beachten. Aktivieren, Deaktivieren und Ändern der Aktion betreffen die gesamte Auswahl, auch über Gruppengrenzen hinweg.

**Reihenfolge.** Den Filter leeren, eine Zeile ziehen oder mit den Pfeiltasten versetzen und **Reihenfolge prüfen** wählen. Nur diese Aktion übernimmt die neue Reihenfolge. Die Sortierung kann die wirksame Firewallentscheidung ändern. Vor dem Anwenden die Reihenfolge prüfen und danach mit Traffic Rules abgleichen.

**Kopien.** Eine Einzelregel markieren und **Auswahl duplizieren** wählen. Für mehrere Regeln den Namen der neuen Gruppe eingeben. Eine komplette Gruppe lässt sich im aufgeklappten Gruppenbereich duplizieren. Alle Kopien werden mit neuen Kennungen deaktiviert angehängt. Unbekannte Optionen bleiben bei lokalen Kopien erhalten.

**Gruppenaustausch.** Über **Gruppe exportieren** eine JSON-Datei speichern. Sie enthält auch Namen, Adressen und zusätzliche Regeloptionen und sollte vertraulich bleiben. Unter **Gruppe importieren** die Datei wählen, Vorschau prüfen und vormerken. Der Import unterstützt bis zu 128 Regeln und 64 KiB. Zielzonen müssen vorhanden sein. Nicht unterstützte Optionen stoppen den Import vollständig. Importierte Regeln bleiben bis zur gesonderten Aktivierung deaktiviert. Details zum [Austauschformat](docs/architecture.md#gruppenverwaltung-in-11).

**Favoriten.** In der Dienstbibliothek mit dem Stern einen Dienst markieren. **Nur Favoriten** mit der Textsuche kombinieren. Die Sterne werden für die aktuelle Routeradresse im Browser gespeichert. Sie ändern die Routerkonfiguration nicht.

**Portlisten.** Im JSON-Editor eigener Vorlagen beispielsweise `"destination_port": [80, 443, "8000-8100"]` eintragen. Das erzeugt eine einzelne TCP- oder UDP-Regel. Eine Suche nach `8080` findet auch diesen Bereich. Einzelne Bereiche wie `"1000-1100"` sind ebenfalls zulässig. Für Quellports gilt dasselbe Format.

## Beispiel

Bei vorhandenen Zonen LAN und DMZ in der Matrix **LAN → DMZ** wählen, den Assistenten öffnen, nur HTTPS markieren und als IPv4-Ziel 192.168.40.10 angeben. Die Vorschau zeigt eine neue TCP-Verbindung auf Port 443 sowie die passende FORWARD-Regel. Eine zusätzliche allgemeine Weiterleitung LAN → DMZ wäre zu weitreichend.

Der Manager zeigt mehrere gemeinsam erstellte Dienste als [Regelgruppe](docs/architecture.md#regelgruppen-und-standard-luci). In LuCI unter **Netzwerk → Firewall → Traffic Rules** bleibt jeder Dienst eine einzeln bearbeitbare Regel. Wer dort eine Regel ändert, sieht den neuen Stand nach dem Neuladen auch im Manager.

## Unterlagen

- [Kompatibilität und Freigabeprüfung](docs/release.md)
- [Jenkins-Build](docs/jenkins.md)

- [Lastenheft und Abnahme](docs/requirements.md)
- [Architektur und Datenfluss](docs/architecture.md)
- [Meilensteine](docs/roadmap.md)
- [Build und Test](docs/development.md)
- [Größenprüfung für den Cudy WR3000 V1](docs/wr3000.md)
- [Vorlagenschema](template-schema.json) und [Webbeispiel](templates/web.json)

Der eigene Projektcode einschließlich Vorlagen, Übersetzungen, Tests und Dokumentation steht unter der [Apache License 2.0](LICENSE) (SPDX `Apache-2.0`).

Dieses Modul wurde mit Vibecoding erstellt.
