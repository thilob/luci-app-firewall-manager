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

Der Katalog liegt im Projekt unter templates/. Seit 0.3 erzeugt der LuCI-Build aus den freigegebenen Vorlagen eine statische Datei `firewallmanager/catalog.json`. Keine zweite manuell gepflegte Kopie. Nur öffentliche Vorlagen dort ausliefern. Private Adressen und lokale Profile gehören in einen zugriffsgeschützten Bereich. Schema und Python-Tests bleiben auf dem Entwicklungsrechner.

## Bestandsansicht in 0.2

Die View lädt über `uci.load('firewall')` die sichtbare Sitzungskonfiguration. `uci.sections('firewall')` liefert die Abschnitte in UCI-Reihenfolge. Die getrennten Tabellen für `zone`, `forwarding` und `rule` erhalten die Reihenfolge innerhalb jedes Typs. Eine Zonenweiterleitung entspricht einem Abschnitt `forwarding`. Portweiterleitungen vom Typ `redirect` gehören nicht zu dieser Liste. Die Nummer der Regel beschreibt die Position in der Regelliste, keine globale Ausführungsreihenfolge.

Die Statusspalte zeigt die Aktivierung laut Konfiguration und zusätzlich sichtbare Vormerkungen aus `(await uci.changes()).firewall`. Die Zahl der Vormerkungen zählt UCI-Operationen. Mehrere können dieselbe Regel betreffen. Auch entfernte Abschnitte bleiben in der Liste der Operationen nachvollziehbar. Der Manager fragt keine nftables-Zähler ab. Fehlende Zonenrichtlinien zeigt er mit dem Wert aus `defaults` oder dem fw4-Standard DROP an. Die Details enthalten nur tatsächlich vorhandene Optionen.

## Lesende Vorschau in 0.3-r2

`catalog.js` verwaltet die Auswahl im Browser anhand von Vorlagen- und Dienst-ID. Suchwörter werden gemeinsam ausgewertet. Reine Zahlen müssen einen Port einschließlich seiner Bereiche oder eine IP-Protokollnummer treffen. Die Vorschau in `preview.js` verarbeitet den beim Seitenaufruf eingelesenen Bestand und die Auswahl in Klickreihenfolge. Änderungen an Entwurfsfeldern oder Auswahl verwerfen das Ergebnis. Der Suchfilter verändert die Auswahl nicht.

Die Vorschau akzeptiert einzelne Hostadressen bei expliziter IP-Familie. Bei IPv4 + IPv6 bleiben beide Adressfelder leer. Die Position zählt alle UCI-Regeln. Seit 0.8 nutzt der Entwurf dieselbe [Regelanalyse](#regelanalyse-in-08) wie der Bestand.

Ab 0.4 lädt `firewallmanager/session.js` beide Konfigurationen und die Vormerkungen direkt über das LuCI-Modul `uci`. `editor.js` stellt Gruppen und die explizite Bestätigung dar. Der Zugriff auf die zwei Konfigurationen ist in getrennten rpcd-Gruppen definiert. Die Prüfung per `session.access` orientiert sich am [LuCI-Formularmodell](https://github.com/openwrt/luci/blob/4574ce50db23612dffab7edd4ea2c3ac4bdc72c6/modules/luci-base/htdocs/luci-static/resources/form.js). Das Paket fordert keine eigenen Shell-, Datei- oder Dienstrechte an. Ohne vollständige Schreibrechte auf beide Konfigurationen und die nötigen UCI-Methoden bietet die Oberfläche nur die Vorschau an.

## Zonenmatrix in 0.5

`firewallmanager/matrix.js` arbeitet auf den bereits eingelesenen UCI-Abschnitten der Sitzung. Die Matrix benötigt keine zusätzlichen Berechtigungen. Sie bildet die benannten Zonen in UCI-Reihenfolge und eine lokale Routerposition ab. Router → Router beschreibt lokalen Verkehr und öffnet keinen Regelentwurf.

| Pfad | Rückfall ohne zutreffende Ausnahme |
|---|---|
| Zone → Router | INPUT der Quellzone |
| Router → Zone | OUTPUT der Zielzone |
| Zone → dieselbe Zone | FORWARD der Zone für gerouteten Verkehr |
| Zone → andere Zone | Globale FORWARD-Richtlinie |

Fehlende Zonenrichtlinien erben den Systemstandard. Fehlt auch dieser, gilt DROP. Die Zuordnung folgt den Ketten im [fw4-Template des Zielstands](https://github.com/openwrt/firewall4/blob/b6e5157527d361f99ad52eaa6da273cb0f2dfd59/root/usr/share/firewall4/templates/ruleset.uc) und der [Verarbeitung von Zonen und Regeln](https://github.com/openwrt/firewall4/blob/b6e5157527d361f99ad52eaa6da273cb0f2dfd59/root/usr/share/ucode/fw4.uc). Der lokale Referenzklon `59a9db8` unterscheidet sich unter anderem bei den Zonenstandards. Maßgeblich ist der im SDK verwendete Stand.

| Anzeige | Einschätzung |
|---|---|
| Allgemein erlaubt | Die berücksichtigten Entscheidungen erlauben den Pfad. Eine aktive allgemeine Weiterleitung kann ihn gegenüber dem Rückfall öffnen. |
| Eingeschränkt | Die Matrix erkennt sowohl erlaubende als auch sperrende Entscheidungen, etwa eine Dienstfreigabe bei ansonsten gesperrtem Pfad. |
| Gesperrt | Die berücksichtigten Entscheidungen führen zu DROP oder REJECT. |
| Unklar | Beispielsweise externe Einbindungen, relevante Adressübersetzungen, eingeschränkte Zonenfamilien oder unbekannte Aktionen erfordern weitere Prüfung. |

`*` erfasst alle Zonen der jeweiligen Seite. Eine Verkehrsregel ohne beide Zonen gehört zum globalen OUTPUT. Die Matrix berücksichtigt globale vor zonenspezifischen Filterregeln. Eine einfache, bedingungslose Entscheidung kann die Betrachtung beenden. Deaktivierte Einträge bleiben in den Details sichtbar und zählen bei der Bewertung nicht mit. Die Regelnummer bezieht sich auf die vollständige Regelliste. Die Detailtabelle behält die UCI-Reihenfolge bei.

Diese Einschätzung für neue Verbindungen ist bewusst grob. Sie löst weder komplexe Überschneidungen noch Routing, Verbindungszustände, dynamische Regeln oder externe nftables-Ketten auf. „Eingeschränkt“ kann auch bei verdeckten Regeln erscheinen. Eine spätere Paketprüfung muss konkrete Adressen, Protokolle und weitere Bedingungen einbeziehen.

Die gewählte Zelle übergibt die Richtung und Zonen an die vorhandene Vorschau. Ein Pfadwechsel entfernt potenziell unpassende Adressen, DHCP-Rolle und Aktion. Der Assistent verwirft die alte Vorschau, behält die Dienste und prüft beim nächsten Entwurf die Kompatibilität. Bei nicht eindeutigen Zonennamen ist die Übergabe gesperrt.

## Vertrag zwischen UI und Generator

Ein Template beschreibt zulässige Richtungen, IP-Familie und einzeln auswählbare Dienste. `any` erlaubt die Auswahl beider Familien oder einer einzelnen. Jede Dienst-ID ist innerhalb der Vorlage eindeutig. Jeder Dienst hat genau ein Protokoll. TCP und UDP benötigen einen Zielport und erlauben einen Quellport. Für EIGRP, OSPF, PIM und VRRP schreibt die Vorschau nur die Protokollnummer als `proto`. Das Modul `protocols.js` vereinheitlicht Namen und Nummern für die Anzeige und den Regelvergleich. Ausgewählte IDs, Aktion, Zonen und Adressen gehören zum Entwurf. Keine Freigabe aus einem bloßen Katalogeintrag ableiten. Vor dem Import Schema, Größe und IDs prüfen.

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

Seit 0.4. Eine Freigabe kann mehrere Dienste zusammenfassen. Für jeden ausgewählten Dienst entsteht genau eine reguläre `config rule` in `/etc/config/firewall`. Beide Oberflächen arbeiten mit denselben Regeln. Ausschließlich die Firewallkonfiguration bestimmt die Wirkung. Eine Gruppe erzeugt weder eine zusätzliche Regel noch eine Zonenweiterleitung.

Für „Webserver DMZ“ wählt der Benutzer HTTP, HTTPS und QUIC. Der Manager zeigt eine aufklappbare Gruppe mit drei Mitgliedern. Unter „Traffic Rules“ stehen drei einzeln bearbeitbare Zeilen. Deaktiviert der Benutzer dort QUIC, zeigt der Manager nach dem Neuladen „2 von 3 aktiviert“. TCP 443 und UDP 443 bleiben eigenständige Dienste. Die Anzeige beschreibt den Konfigurationszustand der Regeln. Ob ein Paket durchkommt, erfordert die separate Pfadauswertung.

### Identität und Speicherung

- Für neue Gruppenmitglieder erzeugt der Manager mit `uci.callAdd('firewall', 'rule', sid, values)` einen benannten Abschnitt. Die Kennung besteht aus `fm_r_` und 32 zufälligen Hexziffern aus dem Browser-Zufallsgenerator. Kollisionen mit allen vorhandenen und vorgemerkten Abschnitten vorab prüfen. Der sichtbare Regelname bleibt frei änderbar.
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

## Vormerken in 0.4

Das Paket enthält die Module `groups.js` und `staging.js` unter `firewallmanager/`. Die Gruppenlogik übernimmt die Optionen eines geprüften Entwurfs als unabhängige Kopie. Sie vergibt zufällige Abschnittskennungen mit 16 Bytes aus `crypto.getRandomValues` und berücksichtigt auch Vormerkungen und Umbenennungen. Ein Dienst ergibt eine Einzelregel. Bei mehreren Diensten folgt die Zuordnung als letzter Schritt.

`groups.prepare` berechnet für Aktivieren und Deaktivieren ausschließlich Änderungen an `enabled`. Die gemeinsame Änderung der Aktion setzt ausschließlich `target` auf ACCEPT, DROP oder REJECT. Beim Herauslösen verbleibt die Regel in der Firewall. Beim Auflösen entfällt nur die Gruppe. Eine ausdrückliche Löschvorschau enthält jede zu entfernende Regel mit Position und bisherigen Optionen. Ist kein Verweis mehr übrig, entfällt auch der Gruppenabschnitt. Bei unklaren Mitgliedern sind Aktionen an der Firewall gesperrt.

`staging.review` bindet eine einmalige Bestätigung an den unveränderlichen Entwurf. Der Manager liest die Sitzung vor dem ersten Schritt frisch ein. Änderungen am Ausgangsstand führen zu einem Vergleich mit alten und neuen Werten. Beim ersten Fehler stoppt die Folge. Der anschließende Lesezugriff prüft den tatsächlichen Stand, auch wenn eine Antwort verloren ging. Schlägt das Lesen fehl, ist das Ergebnis unbekannt. Zwischen Prüfung und einzelnem Aufruf bleibt ein Zeitfenster für weitere Änderungen.

Der Manager verwendet die einzelnen Methoden aus LuCIs `uci.js`. Im geprüften Feed sammelt `uci.save()` mehrere Aufrufe, bevor es auf ihre Ergebnisse wartet. Deshalb ruft der Manager die UCI-Methoden nacheinander auf. Der Ergebnisdialog zeigt die offenen Firewalländerungen und führt zur systemweiten Änderungsansicht von LuCI. Nur dort kann der Benutzer die Änderungen anwenden oder zurücksetzen.

## Paketweg im Entwurf von 0.6

`packetpath.js` erhält die bereits validierten Optionen der einzelnen Entwurfsregel. Quelle und Ziel gemeinsam ergeben FORWARD, nur eine Quellzone ergibt INPUT und nur eine Zielzone OUTPUT. Diese Ableitung entspricht der Richtungsauswahl für normale Filterregeln in [fw4](https://github.com/openwrt/firewall4/blob/b6e5157527d361f99ad52eaa6da273cb0f2dfd59/root/usr/share/ucode/fw4.uc#L2485-L2500).

Grafik und Bildunterschrift verwenden ein gemeinsames Datenmodell für Richtung, Aktion, Protokoll, IP-Familie und beide Endpunkte. Die Grafik wird schmalen Bildschirmen untereinander angepasst. Für Bildschirmleser enthält die Bildunterschrift alle Werte einschließlich der bedingten Wirkung. Der Entwurf liest keine weiteren Konfigurationen. Änderungen an den Formularwerten verwerfen zusammen mit der Vorschau auch den Paketweg.

## Eigene Vorlagen in 0.7

`firewallmanager/templates.js` verwaltet eigene Dienstdefinitionen. Beim Ableiten aus einer Regel übernimmt der Manager nur IP-Familie, Richtung, Protokoll und Ports einschließlich Listen und Bereichen. Aus dem Protokoll und gegebenenfalls dem Zielport bildet er Name und Kennung. Angaben zu Quell- und Zielzone dienen ausschließlich zur Richtungsbestimmung. Freitext aus der Regel, Aktionen und Adressen gelangen nicht in die Vorlage.

Die Prüfung im Browser schränkt das öffentliche Vorlagenformat für lokale Daten ein. Eine Datei enthält genau ein JSON-Objekt mit maximal 64 KiB und 1 bis 64 Diensten. Kennungen beginnen mit einem Kleinbuchstaben und enthalten bis zu 48 ASCII-Kleinbuchstaben, Ziffern oder Bindestriche. Die Präfixe `dhcp4-` und `dhcp6-` bleiben der DHCP-Rollenprüfung vorbehalten. Namen und Kategorien dürfen bis zu 100 Zeichen umfassen. Bei TCP und UDP liegen Zielport und optionaler Quellport zwischen 1 und 65535. Für die Protokollnummern `"88"`, `"89"`, `"103"` und `"112"` sind beide Portfelder unzulässig. Unbekannte Felder führen zur Ablehnung.

Eine lokale Vorlage liegt als benannter Abschnitt vom Typ `template` in `firewall_manager`. Der Name beginnt mit `fm_t_`, gefolgt von der Kennung mit Unterstrichen anstelle von Bindestrichen. Die Option `data` enthält kompaktes JSON. Der Manager überspringt beschädigte oder widersprüchliche Einträge mit einem Hinweis. Öffentliche Kennungen bleiben reserviert. Änderungen erfordern dieselbe Kennung und eine höhere ganzzahlige Version.

Import, Prüfung und Export laufen lokal im Browser. Zum Vormerken nutzt der Manager die bestehende Bestätigung und Bestandsprüfung für genau einen Metadatenabschnitt. Die ACL bleibt unverändert. Die Dienstbibliothek kombiniert beide Quellen. Erst der Regelassistent erzeugt aus ausgewählten Diensten eigenständige UCI-Regeln. Spätere Änderungen und Löschungen der Vorlage wirken sich auf diese Kopien nicht aus.

## Regelanalyse in 0.8

`firewallmanager/conflicts.js` arbeitet im Browser auf einer Momentaufnahme. Die Bestandsansicht vergleicht Verkehrsregeln. In der Vorschau folgen die aktuellen Entwürfe auf die UCI-Regeln. Damit berücksichtigt die Prüfung auch Überschneidungen innerhalb einer Auswahl. Die Analyse ruft keine Schreiboperationen auf und benötigt keine zusätzlichen Rechte.

**Reihenfolge.** In `fw4.uc` ordnet `parse_rule` gewöhnliche Filterregeln den Ketten INPUT, FORWARD oder OUTPUT zu. Ohne Quelle gilt OUTPUT. Mit Quelle und ohne Ziel gilt INPUT, mit beiden Zonen FORWARD. Bei INPUT und FORWARD bestimmt die Quelle die Zonenunterkette, bei OUTPUT das Ziel. `ruleset.uc` wertet globale Regeln vor den Zonensprüngen aus. Der Manager behält die UCI-Position für die Anzeige und die Reihenfolge innerhalb derselben Kette bei. Eine höhere angezeigte Nummer kann daher eine frühere globale Regel bezeichnen.

**Vergleich.** Der Manager vergleicht Richtung, Zonen einschließlich Stern, IP-Familie, Protokoll, Quell- und Zieladressen sowie beide Ports. Ohne Protokoll gilt wie bei firewall4 TCP und UDP. Die Adressprüfung nutzt die LuCI-Parser für IPv4 und IPv6 und vergleicht die Präfixbits. Die Portprüfung führt benachbarte Intervalle zusammen. Vollständige Deckung erfordert, dass eine einzelne frühere Regel alle betrachteten Werte der späteren einschließt. Ein Schnitt in nur einem Teil des Geltungsbereichs ergibt einen Hinweis auf teilweise Überschneidung.

**Auswertung.** Deaktivierte Vorgänger erscheinen als übersprungen. Eine aktive, vollständig deckende Sperre vor ACCEPT verdeckt die Freigabe. Gleiche Aktionen bedeuten Redundanz. Gibt es davor bereits weitere mögliche Treffer, bleibt die entscheidende Aktion offen. Nach dem ersten sicheren vollständigen Treffer endet die Prüfung für diese Regel. Pro Regel erscheinen bis zu 20 einzelne Hinweise und gegebenenfalls ein Auslassungshinweis und der vollständige Treffer.

**Grenzen.** Der Vergleich setzt gültige Zonen und gewöhnliche Filterregeln voraus. Zeitfenster, IP-Sets, Negationen, unbekannte Optionen und andere spezielle Bedingungen erlauben keine sichere Aussage zur Vollabdeckung. Mehrere Teilregeln werden nicht zu einer vollständigen Sperre kombiniert. Komplexe Listen können deshalb nur teilweise erkannt werden. Die Analyse berücksichtigt weder den Verbindungszustand noch NAT, externe Ketten oder die tatsächliche Weiterleitung von Paketen. Ein leerer Bericht belegt keine Erreichbarkeit.

## Paketsimulation in 0.9

Der Reiter verwendet ausschließlich die bereits gelesene UCI-Momentaufnahme. Die Eingaben verbleiben im Browser. `simulation.js` ruft weder UCI noch RPC auf. Die Simulation übernimmt die Normalisierung von Protokollen, Präfixen und Portbereichen aus `conflicts.js`. Jedes Paket benötigt zwei Hostadressen derselben Familie. TCP und UDP benötigen zusätzlich zwei Ports von 1 bis 65535. Für EIGRP, OSPF, PIM und VRRP blendet die Oberfläche beide Felder aus und die Simulation ignoriert zuvor eingetragene Ports. Der Router als Ziel bestimmt INPUT, als Quelle OUTPUT und zwei Netzwerkzonen bestimmen FORWARD.

Für NEW prüft das Modell zuerst globale Filterregeln, dann globale Weiterleitungen und anschließend die entsprechende Zonenunterkette mit ihren Regeln und Weiterleitungen. Die Reihenfolge folgt `parse_rule`, `parse_forwarding` und dem Aufbau der Filterketten in `ruleset.uc` des getesteten firewall4-Feeds. Das Protokoll enthält die zum Zonenpfad gehörenden Einträge bis zur ersten Entscheidung. Bei einem möglichen Treffer mit nicht modellierten Bedingungen endet die Auswertung mit „Unklar“. Ohne Treffer gilt bei INPUT die Quellzonenrichtlinie und bei OUTPUT die Zielzonenrichtlinie. FORWARD innerhalb einer Zone nutzt deren Weiterleitungsrichtlinie, zwischen Zonen die globale Richtlinie. Ohne gesetzte Richtlinie wird DROP angenommen.

ESTABLISHED setzt einen bereits durch conntrack zugeordneten Datenstrom voraus. Im Standardablauf akzeptiert die Zustandsprüfung solche Pakete vor den UCI-Verkehrsregeln. Das Modell sagt nicht voraus, ob eine neue Verbindung diesen Zustand erreichen kann. Eine aktive UCI-Einbindung, eine möglicherweise relevante Adressübersetzung, unklare Zonen oder der explizite Hinweis auf eigene Ketten verhindern eine eindeutige Aussage für beide Zustände.

Die Anwendung ermittelt weder die tatsächliche Route noch dynamische Regeln, automatisch eingebundene nftables-Dateien, TCP-Flags, den aktuellen Stand von Ratenbegrenzungen oder die laufende Verbindungstabelle. Die Zonenwahl setzt den gerouteten Pfad voraus. Lokaler Verkehr über Loopback oder zwischen Geräten auf derselben Layer-2-Strecke ist ausgeklammert. Die Labormessung ist ein eigener Test auf dem Entwicklungsrechner. Sie gehört nicht zum installierten Paket.

## Gruppenverwaltung in 1.1

`management.js` erzeugt unveränderliche Entwürfe für die vorhandene Prüfkette aus `editor.js`, `staging.js` und `session.js`. Die Gruppenansicht erzeugt die Liste der auswählbaren Regeln erst beim Aufklappen. Für neue Gruppen nimmt sie nur ungebundene Regeln mit auswertbarem Aktivierungszustand und ACCEPT, DROP oder REJECT an. Eine benannte Regel lässt sich anhand ihrer vorhandenen UCI-Kennung referenzieren. Für anonyme Regeln verwendet der Manager `uci.rename` wie die WLAN-Ansicht im LuCI-Feed. Die Zuordnung wird erst nach den Umbenennungen vorgemerkt. Ein Abbruch im RPC-Ablauf kann bereits vorgemerkte Umbenennungen hinterlassen. Die Anzeige des gelesenen Zustands und die Prüfung aller LuCI-Änderungen bleiben deshalb erforderlich.

Die Sortierung ersetzt in der vollständigen Abschnittsliste nur die Positionen vom Typ `rule`. `uci.callOrder` erhält alle Abschnittskennungen. Vorab wird die vollständige Auswahl auf fehlende und doppelte Einträge geprüft. Nachher muss das Rücklesen genau die angeforderte Folge liefern. Rechte für `uci.rename` und `uci.order` werden separat geprüft, die ACL-Datei bleibt unverändert. Sammelaktionen schreiben nur `target` oder `enabled`.

Ein Gruppenexport enthält `format` mit Wert `firewall-manager-group-1`, `name` und `rules` in aktueller UCI-Reihenfolge. Interne Punktfelder werden ausgelassen. Der Import akzeptiert nur `name`, `src`, `dest`, `family`, `proto`, `target`, `enabled`, `src_ip`, `dest_ip`, `src_port`, `dest_port`, `log`, `limit` und `icmp_type`. Auch ein eigener Export kann zusätzliche Optionen enthalten und deshalb beim Import abgelehnt werden. Das verhindert, dass Bedingungen beim Übertragen unbemerkt wegfallen. Die Datei enthält keine verbindlichen Abschnittskennungen. Import und Duplizieren erzeugen neue IDs und setzen `enabled` auf `0`. Bei Namenskonflikten folgen numerische Suffixe. Lokale Kopien behalten auch unbekannte Optionen.

In **Dienstvorlagen** stehen für TCP und UDP Quell- und Zielports als Ganzzahl, Bereich in der Form `"8000-8100"` oder Liste mit bis zu 32 Einträgen zur Verfügung. Die Grenzen müssen zwischen 1 und 65535 liegen und aufsteigen. JSON-Schema und Kataloggenerator prüfen öffentliche Vorlagen gemeinsam. `protocols.js` prüft die gleiche Semantik für eigene Vorlagen. Der Entwurf verwendet die durch Leerzeichen getrennte UCI-Darstellung. Die Suche prüft die Zugehörigkeit eines Ports zu den geschlossenen Intervallen.

**Gruppendateien** verwenden dagegen die UCI-Feldnamen und deren Schreibweise. Der folgende Auszug ist eine vollständige Gruppendatei für eine Testumgebung mit den Zonen `lan` und `wan`. Die erste Regel enthält drei Zielportangaben in einem UCI-Wert.

```json
{
  "format": "firewall-manager-group-1",
  "name": "Labortest",
  "rules": [
    {
      "name": "Lab-Web",
      "src": "lan",
      "dest": "wan",
      "proto": "tcp",
      "dest_port": "80 443 8080-8090",
      "target": "DROP"
    },
    {
      "name": "Lab-Ping",
      "family": "ipv4",
      "src": "lan",
      "dest": "wan",
      "proto": "icmp",
      "icmp_type": "echo-request",
      "limit": "10/sec",
      "target": "REJECT"
    }
  ]
}
```

Der Import akzeptiert numerische ICMP-Typen und Kombinationen wie `130/0` mit Werten von 0 bis 255 sowie die Namen aus den OpenWrt-Standardregeln. Für `limit` gelten positive ganzzahlige Raten mit `/sec`, `/min`, `/hour` oder `/day`. Die Vorschau zeigt beide Kopien mit `enabled` auf `0`.

Favoriten liegen unter `firewall-manager.favorites.1` im lokalen Speicher der Browser-Origin. Gespeichert werden ausschließlich Kombinationen aus Vorlagen- und Dienstkennung. Nutzer desselben Browserprofils mit derselben Origin teilen die Favoriten. Bei gesperrtem Speicher bleiben Änderungen bis zum Neuladen nutzbar.

## Netzwerkobjekte in 1.2

### Abbildung auf OpenWrt

Im Referenzklon verarbeitet firewall4 für Filterregeln `src_ip` und `dest_ip` als Listen von Netzen. Der LuCI-Feed stellt beide über `fwtool.addIPOption` in der Standardansicht bereit. Das separate `ipset`-Feld ist dort eine erweiterte Einstellung. Native IP-Sets sind für große oder dynamische Mengen interessant. Sie benötigen zusätzliche Abschnitte mit Familie und Zuordnung der Suchrichtung. Für die begrenzten statischen Objekte in 1.2 werden die Adressen direkt in die Regel geschrieben. Auf diese Weise können die vorhandene Regelanalyse und Paketsimulation die Adressen auswerten. Auch nach Entfernen der Erweiterung bleibt die eingetragene Firewallregel eigenständig wirksam. Der Preis ist die wiederholte Speicherung der Adressen bei mehreren Regeln.

### Format und Grenzen

Die geschützte UCI-Konfiguration `firewall_manager` enthält benannte Abschnitte vom Typ `address_object` mit einer stabilen Kennung `fm_o_` und 32 zufälligen Hexziffern. Die Option `data` enthält den gleichen JSON-Inhalt wie der Einzelobjektexport. Die Datei enthält weder Regelkennungen noch Verknüpfungen.

```json
{
  "format": "firewall-manager-addresses-1",
  "name": "Arbeitsplätze",
  "addresses": [
    "192.0.2.10",
    "192.0.2.64/28",
    "192.0.2.100-192.0.2.150"
  ]
}
```

Der Browser prüft den Dateiumfang von maximal 16 KiB, den eindeutigen Namen mit höchstens 80 Zeichen und 1 bis 128 Einträge derselben Familie. Ein Netz muss an der Präfixgrenze beginnen. Bei einem Bereich gehören beide Grenzen dazu. Die Zerlegung beginnt beim vollständigen Adressraum und verwirft disjunkte Teilnetze. Vollständig enthaltene Teilnetze werden übernommen, die übrigen an der nächsten Bitgrenze geteilt. Das funktioniert auch bei IPv6 ohne Umrechnung in eine ungenaue Fließkommazahl. Mehr als 128 resultierende Präfixe, Überschneidungen, Negationen und gemischte Familien führen zur Ablehnung.

### Verknüpfungen und Konflikte

Beim Erstellen über die Dienstbibliothek entstehen zuerst reguläre Firewallregeln und gegebenenfalls eine Gruppe. Anschließend wird pro gebundener Regelseite eine eigene `address_link`-Sektion mit `rule`, `side` und `object` vorgemerkt. Nur eine ausdrücklich gewählte Verknüpfung zählt. Gleichlautende Adressen in anderen Regeln werden nicht automatisch zugeordnet.

Vor einer Aktualisierung prüft der Manager die gespeicherte Regelkennung, die IP-Familie und die Adressliste der verknüpften Seite. Auch eine geänderte Listenreihenfolge führt zur Prüfung durch den Nutzer. Fehlende Regeln oder doppelte Verknüpfungen sperren die Aktualisierung. Andere Optionen wie Zielaktion oder Protokoll bleiben unangetastet. Änderungen an beiden Seiten derselben Regel werden in einem einzigen UCI-Schritt zusammengefasst. Eine reine Namensänderung betrifft nur das Objekt.

Der Entwurf enthält die betroffenen Regeln mit Position und bestehenden Optionen sowie die neuen Adressen. Die gemeinsame Vormerklogik prüft den Zustand erneut und liest nach der Operation zurück. Bei einem Teilfehler die offenen Änderungen in LuCI prüfen. Eine Aktualisierung über mehrere UCI-Aufrufe ist nicht atomar. Das Lösen einer Referenz entfernt ausschließlich die Metadaten. Beim Löschen von Gruppenmitgliedern im Manager werden auch ihre Objektverknüpfungen entfernt. Extern entfernte Regeln hinterlassen einen Hinweis am Objekt, bis der Nutzer die Verknüpfung löst.
