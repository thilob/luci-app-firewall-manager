# Lastenheft

## Ziel und Grenzen

Ein Administrator wählt auf einem OpenWrt-Gerät einen Dienst, begrenzt dessen Reichweite und erkennt vor dem Speichern die erwartete Wirkung. Die Standardverwaltung bleibt nutzbar. OpenWISP, Multi-Geräte-Betrieb, automatische DNAT-Erstellung und ein eigener Firewall-Dienst liegen außerhalb der ersten Version.

## Nutzerablauf

1. **Bestand** zeigt Zonen mit Input, Output, Forward, zugeordneten Netzen, Weiterleitungen und geordneten Regeln. Aktive, deaktivierte und vorgemerkte Änderungen unterscheiden.
2. **Matrix** ordnet Quellen den Zeilen und Ziele den Spalten zu. „Dieser Router“ ist eine eigene Achsenposition. Zellen zeigen allgemein erlaubt, eingeschränkt, gesperrt oder unklar in Text und Farbe. Die Diagonale unterscheidet gerouteten Verkehr und lokale Layer-2-Kommunikation. Ein Klick filtert die Details und übernimmt die Richtung im Assistenten.
3. **Bibliothek** sucht nach Name, Protokoll und Port. Jeder Dienst ist einzeln wählbar. Kein vorausgewählter Dienst. Benutzer können Vorlagen später aus Regeln ableiten und vor einem Export Adressen entfernen.
4. **Assistent** verlangt Richtung, gültige Zonen, IP-Familie und mindestens einen Dienst. Zeige Quell- und Zieladresse, Quell- und Zielport getrennt. Eine leere Adressbeschränkung als „alle Adressen“ kennzeichnen. Bei Freigaben aus WAN vor Zugriff auf den Router warnen.
5. **Vorschau** zeigt den Paketweg, die Position je neuer Regel, einen verständlichen Satz, UCI-Differenz und mögliche Überschneidungen. Bei geänderten Ausgangsdaten neu laden und vergleichen. Abbrechen hinterlässt keine Änderungen.
6. **Übernehmen** erzeugt je ausgewähltem Dienst eine reguläre Traffic Rule. Namen auf Kollision prüfen. Erst nach Bestätigung vormerken. Alle ausstehenden Änderungen vor dem gemeinsamen LuCI-Anwenden sichtbar machen.
7. **Analyse** erklärt für ein Testpaket Richtung, Treffer und übersprungene Regeln. Unbekannte Einflüsse offenlegen. Eine Simulation und eine Messung am laufenden Gerät klar unterscheiden.
8. **Regelgruppen** fassen mehrere Dienste einer Freigabe im Manager zusammen. In „Traffic Rules“ bleibt jede Regel einzeln sichtbar und bearbeitbar. Die [Gruppenansicht](architecture.md#regelgruppen-und-standard-luci) zeigt aktuelle Werte, gemischte Zustände und fehlende Mitglieder. Benutzer können Regeln gemeinsam bearbeiten, einzeln herauslösen oder die Gruppe ohne Löschung der Regeln auflösen.

## Abnahmeszenarien

| Fall | Eingabe | Erwartung |
|---|---|---|
| A1 | LAN → DMZ, Web, nur HTTPS, Ziel 192.168.40.10 | Eine TCP-Regel für 443, kein Port 80, kein UDP, keine allgemeine Zonenweiterleitung |
| A2 | Mail, nur SMTP und IMAPS | Genau TCP 25 und 993, keine Submission-Ports |
| A3 | IoT → Router, DHCPv4-Anfrage | UDP 68 → 67, IPv4, kein erzwungenes Quellsubnetz |
| A4 | Router als DHCP-Client, Antwort aus WAN | INPUT UDP 67 → 68, vorhandene Deckung prüfen |
| A5 | WAN → öffentliche Router-IP, privater Webserver dahinter | Auf Portweiterleitung hinweisen. Kein automatisches INPUT-ACCEPT |
| A6 | Frühere vollständige Sperre im selben Pfad | Verdeckte Freigabe mit Regelbezug melden. Keine automatische Umordnung |
| A7 | Eigene nftables-Kette unbekannter Wirkung | Ergebnis unklar mit Begründung |
| A8 | IPv6-Ziel mit IPv4-Vorlage oder keine Auswahl | Übernahme blockiert |
| A9 | Abbruch, Vorlagenupdate oder Deinstallation | Vorhandene Firewallkonfiguration bleibt erhalten |
| A10 | Deaktivierte Sperre vor passender Freigabe | Sperre sichtbar überspringen |
| A11 | Zwei gleichzeitige Bearbeiter | Veraltete Vorschau verwerfen, fremde Änderungen erhalten |
| A12 | Webserver mit HTTP, HTTPS und QUIC anlegen, anwenden und neu anmelden | Eine Gruppe und genau drei Standardregeln für TCP 80, TCP 443 und UDP 443 bleiben sichtbar. Keine zusätzliche Weiterleitung. |
| A13 | QUIC in „Traffic Rules“ umbenennen, deaktivieren und verschieben, HTTPS klonen | Nach Neuladen zwei von drei Mitgliedern aktiviert. Name und Position stimmen, Kopie bleibt einzeln. |
| A14 | Ziel eines Mitglieds extern ändern, ein anderes löschen | Aktuelles Ziel und fehlender Verweis sichtbar. Keine automatische Neuerstellung, Sammelaktion bis zur Klärung gesperrt. |
| A15 | Zwei Mitglieder deaktivieren, fremde Regel dazwischen, danach Gruppe auflösen | Nur die beiden Aktivierungswerte ändern sich. Reihenfolge und fremde Optionen bleiben erhalten. Auflösen ändert die Firewall-Prüfsumme nicht. |
| A16 | Eine Regel oder die Zugehörigkeit nach Vorschau ändern, danach Teilfehler beim Vormerken simulieren | Veraltete Vorschau verworfen. Bei Teilfehler tatsächliche Vormerkungen angezeigt, kein Anwenden oder globales Zurücksetzen. |
| A17 | Gleiche Vorlage zweimal verwenden, dann Zuordnungsdaten unlesbar machen | Zwei unabhängige Gruppen. Ohne Metadaten bleiben alle berechtigten Einzelregeln sichtbar und Gruppenaktionen gesperrt. |
| A18 | Ein Mitglied herauslösen, danach übrige Gruppenregeln ausdrücklich löschen | Herausgelöste Regel bleibt unverändert. Nur bestätigte Regeln und zugehörige Verweise werden entfernt. |

## Qualität

Tastaturbedienung, lesbare Tabellen auf kleinen Bildschirmen, keine Bedeutung allein durch Farben. Fehlende Berechtigungen und leere Konfigurationen verständlich anzeigen. Für die spätere Veröffentlichung unterstützte OpenWrt- und LuCI-Stände anhand der Testprotokolle ausweisen.
