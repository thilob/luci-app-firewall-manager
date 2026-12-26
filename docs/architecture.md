# Architektur

## Komponenten und Grenzen

```mermaid
flowchart TD
    A[LuCI UCI und Firewall-Modell] --> B[Geordneter Bestand]
    B --> C[Matrix und Analyse]
    B --> J[Gruppenansicht]
    K[UCI firewall_manager] --> J
    J --> F
    T[Standard-LuCI Traffic Rules] --> A
    D[JSON-Katalog] --> E[Assistent]
    E --> F[Regelentwurf im Browser]
    B --> F
    F --> C
    F --> G[Bestätigte Vorschau]
    G --> H[LuCI Änderungen vormerken]
    H --> I[Speichern und Anwenden]
```

Der Katalog liegt im Projekt unter templates/. Für 0.3 beim Paketbau die geprüften JSON-Dateien als statische Ressourcen einbinden. Keine zweite manuell gepflegte Kopie. Nur öffentliche Vorlagen dort ausliefern. Private Adressen und lokale Profile gehören in einen zugriffsgeschützten Bereich. Schema und Python-Tests bleiben auf dem Entwicklungsrechner.

## Bestandsansicht in 0.2

Die View lädt über `uci.load('firewall')` die sichtbare Sitzungskonfiguration. `uci.sections('firewall')` liefert die Abschnitte in UCI-Reihenfolge. Die getrennten Tabellen für `zone`, `forwarding` und `rule` erhalten die Reihenfolge innerhalb jedes Typs. Eine Zonenweiterleitung entspricht einem Abschnitt `forwarding`. Portweiterleitungen vom Typ `redirect` gehören nicht zu dieser Liste. Die Nummer der Regel beschreibt die Position in der Regelliste, keine globale Ausführungsreihenfolge.

Die Statusspalte zeigt die Aktivierung laut Konfiguration und zusätzlich sichtbare Vormerkungen aus `(await uci.changes()).firewall`. Die Zahl der Vormerkungen zählt UCI-Operationen. Mehrere können dieselbe Regel betreffen. Auch entfernte Abschnitte bleiben in der Liste der Operationen nachvollziehbar. Der Manager fragt keine nftables-Zähler ab. Fehlende Zonenrichtlinien zeigt er mit dem Wert aus `defaults` oder dem fw4-Standard DROP an. Die Details enthalten nur tatsächlich vorhandene Optionen.

## Vertrag zwischen UI und Generator

Ein Template beschreibt zulässige Richtungen, IP-Familie und einzeln auswählbare Dienste. `any` erlaubt die Auswahl beider Familien oder einer einzelnen. Jede Dienst-ID ist innerhalb der Vorlage eindeutig. Pro Dienst genau ein Protokoll und Zielport, optional ein Quellport. Die erste Version unterstützt TCP und UDP. Ausgewählte IDs, Aktion, Zonen und Adressen gehören zum Entwurf. Keine Freigabe aus einem bloßen Katalogeintrag ableiten. Vor dem Import Schema, Größe und IDs prüfen.

| Entwurfsrichtung | UCI src | UCI dest |
|---|---|---|
| input | Quellzone | entfällt |
| output | entfällt | Zielzone |
| forward | Quellzone | Zielzone |

„Dieser Router“ ist ein UI-Wert. Ein Stern ist kein Ersatz für ein fehlendes Feld. Eine fehlende Zone bei FORWARD darf niemals unbemerkt eine lokale Regel erzeugen. Ausgewählte Aktion explizit auf ACCEPT, REJECT oder DROP begrenzen.

Beispiel A1 aus dem Lastenheft

```text
config rule
    option name 'Allow-LAN-Web-HTTPS'
    option src 'lan'
    option dest 'dmz'
    option family 'ipv4'
    option dest_ip '192.168.40.10'
    option proto 'tcp'
    option dest_port '443'
    option target 'ACCEPT'
```

Für DHCP die Rolle des Routers abfragen. Als Server empfängt er Anfragen und sendet Antworten, als Client umgekehrt. Bei DHCP-Relay separat prüfen. DNS über TCP und UDP sowie HTTPS und QUIC bleiben eigenständig. Portnummern allein bestätigen keinen laufenden Dienst.

## Regelgruppen und Standard-LuCI

Geplant ab 0.4. Eine Freigabe kann mehrere Dienste zusammenfassen. Für jeden ausgewählten Dienst entsteht genau eine reguläre `config rule` in `/etc/config/firewall`. Beide Oberflächen arbeiten mit denselben Regeln. Ausschließlich die Firewallkonfiguration bestimmt die Wirkung. Eine Gruppe erzeugt weder eine zusätzliche Regel noch eine Zonenweiterleitung.

Für „Webserver DMZ“ wählt der Benutzer HTTP, HTTPS und QUIC. Der Manager zeigt eine aufklappbare Gruppe mit drei Mitgliedern. Unter „Traffic Rules“ stehen drei einzeln bearbeitbare Zeilen. Deaktiviert der Benutzer dort QUIC, zeigt der Manager nach dem Neuladen „2 von 3 aktiviert“. TCP 443 und UDP 443 bleiben eigenständige Dienste. Die Anzeige beschreibt den Konfigurationszustand der Regeln. Ob ein Paket durchkommt, erfordert die separate Pfadauswertung.

### Identität und Speicherung

- Für neue Gruppenmitglieder erzeugt der Manager mit `uci.add('firewall', 'rule', sid)` einen benannten Abschnitt. Die Kennung besteht aus `fm_r_` und 32 zufälligen Hexziffern aus dem Browser-Zufallsgenerator. Kollisionen mit allen vorhandenen und vorgemerkten Abschnitten vorab prüfen. Der sichtbare Regelname bleibt frei änderbar.
- Die geschützte UCI-Konfiguration `/etc/config/firewall_manager` enthält je Gruppe einen Abschnitt vom Typ `group` mit eigener stabiler ID, Anzeigename und einer Liste von Regelkennungen. Vorlagen-ID und Version sind optionale Herkunftsangaben. Keine Adress-, Port- oder Aktionswerte als zweite Regeldefinition speichern. Keine eigenen Optionen an fw4-Regeln anhängen.
- Die Gruppen-ID bezeichnet eine konkrete Freigabe. Zwei Anwendungen derselben Vorlage ergeben unabhängige Gruppen. Bei einem einzelnen Dienst genügt eine Einzelregel. Bestehende Regeln außerhalb der Gruppe bleiben unberührt. Keine automatische Zuordnung anhand von Präfix, Name, Reihenfolge, Port, Ähnlichkeit oder temporärer ID eines anonymen Abschnitts.
- Bis 0.3 bleibt der Zugriff lesend. Ab 0.4 die UCI-Rechte für die Zuordnung getrennt prüfen. Fehlen Leserechte oder Metadaten, bleibt die zulässige Einzelansicht verfügbar. Ohne die erforderlichen Schreibrechte keine Gruppenänderung vormerken. Eine Deinstallation darf keine Firewallabschnitte löschen, umbenennen oder umsortieren.

Beispiel für die Zuordnung im geplanten UCI-Paket `firewall_manager`

```text
config group 'fm_g_4c8f3a98145b4431a7792d96e15d3a80'
    option name 'Webserver DMZ'
    option template_id 'web'
    option template_version '1'
    list member 'fm_r_c8a983a42c8e4601a0d4c201764c67da'
    list member 'fm_r_1ccbc84675434334af559f3733c7611c'
    list member 'fm_r_7982810278304beda5b87f4c7b5bc4ee'
```

Jede Referenz muss genau einen benannten Abschnitt vom Typ `rule` bezeichnen. Eine Regel gehört höchstens einer Gruppe an. Die Reihenfolge der Liste hat keine Wirkung auf fw4. Auch bei dazwischenliegenden fremden Regeln behalten Matrix, Vorschau und Analyse die tatsächliche Firewallreihenfolge und die Position jedes Mitglieds bei.

### Änderungen über „Traffic Rules“

Beim Öffnen und Aktualisieren beide UCI-Bestände einschließlich der für die Sitzung sichtbaren Vormerkungen neu lesen. Die Gruppe zeigt die aktuellen Namen, Aktionen, Ziele, Dienste, Positionen und Aktivierungszustände. Unterschiedliche Werte als „gemischt“ kennzeichnen und je Mitglied auflösen. Eine gemeinsame Richtung oder Aktion nur bei Übereinstimmung anzeigen.

| Änderung außerhalb des Managers | Verhalten beim nächsten Abgleich |
|---|---|
| Name, Port, Ziel oder Aktivierung geändert | Aktuelle Regel anhand der Abschnittskennung anzeigen. Keine Rücksetzung auf Vorlagenwerte. |
| Regel verschoben oder fremde Regel eingefügt | Neue Positionen zeigen. Keine automatische Zusammenführung oder Umordnung. |
| Mitglied geklont | Original bleibt zugeordnet. Die Kopie besitzt eine eigene Kennung und steht einzeln. |
| Mitglied entfernt oder Abschnittskennung geändert | Fehlende Referenz und Anzahl vorhandener Mitglieder anzeigen. Keine Wiederherstellung oder Ersatzsuche. |
| Doppelte Zuordnung, falscher Abschnittstyp oder nicht unterstützte Regel | Betroffene Gruppe als klärungsbedürftig markieren. Sammeländerungen sperren. |
| Vorlage geändert oder entfernt | Regelwerte und Zuordnung bleiben erhalten. |

Fehlende oder ungültige Verweise lassen sich nach Bestätigung aus den Metadaten lösen. Auch bei einer leeren Gruppe erfolgt keine automatische Bereinigung. Ein externer Austausch unter derselben Kennung lässt sich ohne Historie nicht sicher von einer Bearbeitung unterscheiden. Deshalb vor jeder Sammelaktion die tatsächlich betroffenen Regeln mit ihren aktuellen Werten auflisten.

### Gemeinsame Bearbeitung

1. **Auswahl.** Gruppe aufklappen und einzelne Mitglieder oder ausdrücklich alle auswählen. Aktivieren, Deaktivieren und gemeinsame Änderungen an unterstützten Feldern betreffen nur die Auswahl. Änderungen an einer Gruppe erfolgen unabhängig von der ursprünglichen Vorlage.
2. **Vorschau.** Für jedes Mitglied Kennung, Position, alten und neuen Wert zeigen. Nur ausgewählte Felder ändern und unbekannte Optionen erhalten. „Gruppe auflösen“ entfernt ausschließlich die Zuordnung. „Regeln löschen“ erfordert eine eigene Bestätigung mit allen betroffenen Regeln und entfernt deren Verweise. Bei fehlenden Mitgliedern zuerst die Zuordnung klären.
3. **Abgleich.** Unmittelbar vor dem Vormerken frische Daten mit dem Ausgangsstand beider Konfigurationen vergleichen, einschließlich Reihenfolge, unbekannter Optionen und sichtbarer Vormerkungen. Bei Abweichung die Vorschau verwerfen, Unterschiede zeigen und erneut bestätigen lassen. Abbrechen vor dem Vormerken schreibt nichts.
4. **Vormerken.** Nur die bestätigte Differenz über LuCI-UCI vormerken. Beide Konfigurationen und weitere offene Änderungen vor dem gemeinsamen Speichern und Anwenden anzeigen. Mehrere UCI-Aufrufe garantieren keine atomare Änderung. Bei Teilfehlern stoppen, neu einlesen und bereits vorgemerkte Änderungen konkret ausweisen. Kein automatisches Anwenden und kein pauschales Zurücksetzen fremder Änderungen.

### Grundlage der Entscheidung

Im [getesteten SDK-Stand](labor.md) verwendet [Traffic Rules](https://github.com/openwrt/luci/blob/4574ce50db23612dffab7edd4ea2c3ac4bdc72c6/applications/luci-app-firewall/htdocs/luci-static/resources/view/firewall/rules.js) eine Tabelle für `rule` und filtert `SNAT` heraus. [form.js](https://github.com/openwrt/luci/blob/4574ce50db23612dffab7edd4ea2c3ac4bdc72c6/modules/luci-base/htdocs/luci-static/resources/form.js) liest die Abschnitte nach Typ. [uci.js](https://github.com/openwrt/luci/blob/4574ce50db23612dffab7edd4ea2c3ac4bdc72c6/modules/luci-base/htdocs/luci-static/resources/uci.js) unterstützt benannte Abschnitte. [fw4](https://github.com/openwrt/firewall4/blob/b6e5157527d361f99ad52eaa6da273cb0f2dfd59/root/usr/share/ucode/fw4.uc) wertet die Regelabschnitte einzeln aus und warnt bei unbekannten Optionen. Das Zusammenspiel der Gruppen mit diesen Komponenten ist in 0.4 in der VM nachzuweisen.

## Auswertung

Bewahre UCI-Abschnitts-ID, Reihenfolge, Aktivierung und unbekannte Optionen. Erzeuge für jede Prüfung einen Schritt mit Regelbezug, Bedingung, Ergebnis und Grund. Berücksichtige Verbindungszustand, NAT, Zonenweiterleitungen und Rückfallrichtlinien. Prüfe nur vergleichbare Bedingungen innerhalb erreichbarer Pfade. Logging allein beendet keine Kette. Unbekannte Sprünge oder zusätzliche Filterketten verhindern eine sichere Aussage. Kein globales „erste Zeile gewinnt“. Zeige getrennt, ob die Daten aus Entwurf, gespeicherter Konfiguration oder laufendem Regelsatz stammen.

## Referenzen

- [LuCI Firewall](https://github.com/openwrt/luci/tree/master/applications/luci-app-firewall)
- [fw4-Richtungstests](https://github.com/openwrt/firewall4/blob/master/tests/03_rules/01_direction)
- [fw4-Ketten](https://github.com/openwrt/firewall4/blob/master/root/usr/share/firewall4/templates/ruleset.uc)

Bei abweichenden Versionen die lokalen Quellen für das gewählte Ziel auswerten.
