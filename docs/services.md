# Dienstbibliothek ab 1.0 RC1 r4

Die Bibliothek liefert 74 einzeln auswählbare Dienste in 31 Vorlagen. Die Suche verknüpft Begriffe. `tcp 3389` findet RDP über TCP, `routing` alle 15 Routing-Einträge und `ip 89` beide OSPF-Varianten. Eine reine Zahl kann einen Quellport, Zielport oder eine IP-Protokollnummer bezeichnen. Die Spalten unterscheiden diese Fälle. Die Auswahl bleibt beim Filtern erhalten.

## Neue Anwendungen

| Bereich | Dienste und Zielports |
|---|---|
| Fernzugriff | RDP TCP und UDP 3389, VNC/RFB TCP 5900 |
| Dateien und Druck | SMB/CIFS TCP 445, NFSv4 TCP 2049, rsync TCP 873, TFTP UDP 69, IPP/IPPS TCP 631, JetDirect/RAW TCP 9100 |
| Datenbanken | PostgreSQL TCP 5432, MySQL/MariaDB TCP 3306, Microsoft SQL Server TCP 1433, Redis TCP 6379, MongoDB TCP 27017 |
| DNS und Diensterkennung | DNS over TLS TCP 853, DNS over QUIC UDP 853, mDNS/Bonjour UDP 5353, SSDP/UPnP UDP 1900 |
| VPN | WireGuard UDP 51820, OpenVPN UDP und TCP 1194, IPsec IKE UDP 500, IPsec NAT-T UDP 4500 |
| Überwachung und Anmeldung | SNMP UDP 161, SNMP Trap UDP 162, Syslog UDP 514, Syslog TLS TCP 6514, RADIUS-Authentifizierung UDP 1812 und Abrechnung UDP 1813 |
| Telefonie | SIP UDP und TCP 5060, SIP TLS TCP 5061, STUN/TURN UDP 3478, TURN TLS TCP 5349 |
| Nachrichtendienste | XMPP Client TCP 5222 und Server TCP 5269, AMQP TCP 5672, AMQP TLS TCP 5671 |

Die Ports sind Vorlagenwerte. Vor der Übernahme die tatsächliche Konfiguration und die Gegenstelle prüfen. Bei abweichenden Ports eine eigene Vorlage verwenden. WireGuard nutzt hier den Beispielport 51820. Bei SIP sind RTP-Medienports separat zu planen. Bei klassischem IPsec wird ESP nicht automatisch freigegeben. TFTP-Datenkanäle und TURN-Relay-Ports sind nicht Bestandteil der genannten Einzelregeln. Eine Regel für mDNS oder SSDP richtet keine Weiterleitung von Multicast-Verkehr zwischen Netzen ein.

## Routing und Nachbarschaftsprotokolle

| Dienst | Protokoll und Port | IP-Familie | Richtungen |
|---|---|---|---|
| BGP | TCP 179 | beide | INPUT, OUTPUT, FORWARD |
| RIP v1/v2 | UDP 520 | IPv4 | INPUT, OUTPUT |
| RIPng | UDP 521 | IPv6 | INPUT, OUTPUT |
| OSPFv2 | IP 89 | IPv4 | INPUT, OUTPUT |
| OSPFv3 | IP 89 | IPv6 | INPUT, OUTPUT |
| EIGRP | IP 88 | beide | INPUT, OUTPUT |
| PIM | IP 103 | beide | INPUT, OUTPUT |
| VRRP | IP 112 | beide | INPUT, OUTPUT |
| Babel | UDP 6696 als Quell- und Zielport | beide | INPUT, OUTPUT |
| OLSR | UDP 698 | beide | INPUT, OUTPUT |
| MPLS LDP | TCP und UDP 646 | beide | INPUT, OUTPUT |
| BFD | UDP 3784 Single-hop, 3785 Echo, 4784 Multihop | beide | INPUT, OUTPUT, FORWARD |

Die Richtungen beschreiben die angebotenen Vorlagen. Bei einer Routing-Nachbarschaft mit dem Router die Eingangszone und möglichst die Quelladresse des Peers angeben. Zieladressen richten sich nach dem konkreten Unicast- oder Multicast-Betrieb. Die Vorlagen wählen keine Peer-Adressen, installieren keine Routingsoftware und aktivieren keine Protokolle.

Beispiel für einen OSPFv2-Nachbarn mit der Dokumentationsadresse 192.0.2.10 in der Zone LAN. In der Bibliothek `ospfv2` auswählen, INPUT, LAN und IPv4 einstellen und als Quelladresse 192.0.2.10 angeben. Die Vorschau enthält `option proto '89'` und keine Portoptionen. Der Paketweg zeigt OSPF (IP 89). Bei OSPFv3 stattdessen IPv6 wählen. Bei einer falschen Familie oder einer unzulässigen Richtung erscheint eine Fehlermeldung.

## Quellen

- [IANA-Dienst- und Portregister](https://www.iana.org/assignments/service-names-port-numbers/service-names-port-numbers.xhtml) und [IANA-IP-Protokollnummern](https://www.iana.org/assignments/protocol-numbers/protocol-numbers.xhtml)
- [WireGuard Quick Start](https://www.wireguard.com/quickstart/) für den Beispielport
- [RFC 8966](https://www.rfc-editor.org/rfc/rfc8966.html#section-4.1) für Babel
