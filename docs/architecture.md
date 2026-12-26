# Architektur

## Komponenten und Grenzen

```mermaid
flowchart TD
    A[LuCI UCI und Firewall-Modell] --> B[Geordneter Bestand]
    B --> C[Matrix und Analyse]
    D[JSON-Katalog] --> E[Assistent]
    E --> F[Regelentwurf im Browser]
    B --> F
    F --> C
    F --> G[Bestätigte Vorschau]
    G --> H[LuCI Änderungen vormerken]
    H --> I[Speichern und Anwenden]
```

Der Katalog liegt im Projekt unter templates/. Für 0.3 beim Paketbau die geprüften JSON-Dateien als statische Ressourcen einbinden. Keine zweite manuell gepflegte Kopie. Nur öffentliche Vorlagen dort ausliefern. Private Adressen und lokale Profile gehören in einen zugriffsgeschützten Bereich. Schema und Python-Tests bleiben auf dem Entwicklungsrechner.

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

## Auswertung

Bewahre UCI-Abschnitts-ID, Reihenfolge, Aktivierung und unbekannte Optionen. Erzeuge für jede Prüfung einen Schritt mit Regelbezug, Bedingung, Ergebnis und Grund. Berücksichtige Verbindungszustand, NAT, Zonenweiterleitungen und Rückfallrichtlinien. Prüfe nur vergleichbare Bedingungen innerhalb erreichbarer Pfade. Logging allein beendet keine Kette. Unbekannte Sprünge oder zusätzliche Filterketten verhindern eine sichere Aussage. Kein globales „erste Zeile gewinnt“. Zeige getrennt, ob die Daten aus Entwurf, gespeicherter Konfiguration oder laufendem Regelsatz stammen.

## Referenzen

- [LuCI Firewall](https://github.com/openwrt/luci/tree/master/applications/luci-app-firewall)
- [fw4-Richtungstests](https://github.com/openwrt/firewall4/blob/master/tests/03_rules/01_direction)
- [fw4-Ketten](https://github.com/openwrt/firewall4/blob/master/root/usr/share/firewall4/templates/ruleset.uc)

Bei abweichenden Versionen die lokalen Quellen für das gewählte Ziel auswerten.
